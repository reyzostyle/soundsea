import { API_BASE } from "./api";

// Studio edit settings. Times are in seconds of the ORIGINAL file; fades are in
// seconds of the result. The server (/api/render) and the preview below read the
// same numbers the same way, so what you hear is what gets saved.
export type StudioSettings = {
  start: number;
  end: number;
  speed: number; // 0.5–1.5, resampled: pitch moves with tempo, like "sped up" edits
  bass: number; // dB of low-shelf boost, 0–15
  reverb: number; // 0–1
  fadeIn: number;
  fadeOut: number;
};

// the three stops of the speed switch
export const SPEEDS = { slowed: 0.85, normal: 1, fast: 1.25 };
export type SpeedName = keyof typeof SPEEDS;
export const speedName = (speed: number): SpeedName => (speed < 0.995 ? "slowed" : speed > 1.005 ? "fast" : "normal");

// "Song (sped up + bass boosted)" — what the saved copy is called
export function editSuffix(s: StudioSettings): string {
  const parts: string[] = [];
  if (s.speed > 1.005) parts.push("sped up");
  if (s.speed < 0.995) parts.push("slowed");
  if (s.reverb > 0) parts.push("reverb");
  if (s.bass > 0) parts.push("bass boosted");
  return parts.length ? parts.join(" + ") : "cut";
}

export async function renderEdit(filename: string, s: StudioSettings): Promise<{ filename: string; duration: number }> {
  const res = await fetch(`${API_BASE}/api/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, ...s }),
  });
  const data = (await res.json().catch(() => null)) as { filename?: string; duration?: number; error?: string } | null;
  if (!res.ok || !data?.filename) throw new Error(data?.error || `Render failed (${res.status})`);
  return { filename: data.filename, duration: data.duration ?? s.end - s.start };
}

/** Loudness 0–1 at `count` evenly spread points, for drawing the waveform. */
export function computePeaks(buffer: AudioBuffer, count: number): Float32Array {
  const data = buffer.getChannelData(0);
  const step = data.length / count;
  const peaks = new Float32Array(count);
  let max = 0;
  for (let i = 0; i < count; i++) {
    const to = Math.min(data.length, Math.floor((i + 1) * step));
    let peak = 0;
    for (let j = Math.floor(i * step); j < to; j += 8) {
      const v = Math.abs(data[j]);
      if (v > peak) peak = v;
    }
    peaks[i] = peak;
    if (peak > max) max = peak;
  }
  // a gentle curve, or loud modern masters draw as one solid block
  if (max > 0) for (let i = 0; i < count; i++) peaks[i] = Math.pow(peaks[i] / max, 1.6);
  return peaks;
}

// Same shape as the server's impulse response: 2.5s of exponentially decaying noise.
const impulses = new Map<number, AudioBuffer>();
function impulse(rate: number): AudioBuffer {
  let ir = impulses.get(rate);
  if (!ir) {
    const len = Math.round(rate * 2.5);
    ir = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    }
    impulses.set(rate, ir);
  }
  return ir;
}

export async function decodeTrack(url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status === 404 ? "The audio file for this track is gone from the server." : "Could not load the audio.");
  // decoding needs no sound output, so nothing is opened before the first tap on play
  return new OfflineAudioContext(2, 1, 44100).decodeAudioData(await res.arrayBuffer());
}

type Graph = {
  ctx: AudioContext;
  born: number;
  shelf: BiquadFilterNode;
  dry: GainNode;
  wet: GainNode;
  fade: GainNode;
};

/**
 * Live preview of an edit. This plays a decoded buffer through its own Web Audio
 * graph and never touches the main <audio> player, so background playback on iOS
 * is unaffected: the studio is a foreground screen anyway.
 *
 * The audio output is opened inside the tap on play, and opened again if the browser
 * has put it to sleep (another app, a call, headphones, a tab left alone). A sleeping
 * output reports no error, it is just silent.
 */
export class StudioPreview {
  private g: Graph | null = null;
  private source: AudioBufferSourceNode | null = null;
  // playhead bookkeeping, so position stays right while speed changes mid-play
  private anchorCtxTime = 0;
  private anchorPos = 0;
  private rate = 1;
  private endPos = 0;

  constructor(private buffer: AudioBuffer | null = null) {}

  get ready() {
    return this.buffer !== null;
  }
  setBuffer(buffer: AudioBuffer) {
    this.buffer = buffer;
  }
  /** open the output now, inside a tap, for a sound that comes a moment later */
  wake() {
    this.open();
  }

  private open(): Graph {
    const old = this.g;
    if (old && (old.ctx.state === "running" || performance.now() - old.born < 800)) return old;
    void old?.ctx.close().catch(() => {});
    // on an iPhone the ring switch mutes Web Audio unless the page says it plays music
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const ctx = new AudioContext();
    const shelf = ctx.createBiquadFilter();
    shelf.type = "lowshelf";
    shelf.frequency.value = 100;
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse(ctx.sampleRate);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.ratio.value = 20;
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const fade = ctx.createGain();
    shelf.connect(dry).connect(fade);
    shelf.connect(convolver).connect(wet).connect(fade);
    fade.connect(limiter).connect(ctx.destination);
    void ctx.resume().catch(() => {});
    this.g = { ctx, born: performance.now(), shelf, dry, wet, fade };
    return this.g;
  }

  get playing() {
    return this.source !== null;
  }

  /** started, but the output fell asleep: nothing is heard */
  get stuck() {
    return !!this.source && !!this.g && this.g.ctx.state !== "running" && performance.now() - this.g.born > 800;
  }

  play(s: StudioSettings, from: number, onEnded: () => void) {
    this.stop();
    const { ctx, shelf, fade } = this.open();
    const startAt = Math.min(Math.max(from, s.start), s.end - 0.05);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(shelf);
    this.source = src;
    this.apply(s);

    const now = ctx.currentTime;
    this.anchorCtxTime = now;
    this.anchorPos = startAt;
    this.endPos = s.end;

    // fades are scheduled in real (output) time
    const outLeft = (s.end - startAt) / s.speed;
    const g = fade.gain;
    g.cancelScheduledValues(now);
    const intoFadeIn = (startAt - s.start) / s.speed;
    if (s.fadeIn > 0 && intoFadeIn < s.fadeIn) {
      g.setValueAtTime(intoFadeIn / s.fadeIn, now);
      g.linearRampToValueAtTime(1, now + (s.fadeIn - intoFadeIn));
    } else {
      g.setValueAtTime(1, now);
    }
    if (s.fadeOut > 0) {
      const fadeStart = Math.max(0, outLeft - s.fadeOut);
      g.setValueAtTime(fadeStart > 0 ? 1 : outLeft / s.fadeOut, now + fadeStart);
      g.linearRampToValueAtTime(0, now + outLeft);
    }

    src.onended = () => {
      if (this.source === src) {
        this.source = null;
        onEnded();
      }
    };
    src.start(now, startAt, s.end - startAt);
  }

  /** Speed, bass and reverb follow the controls live; trim and fades need a restart. */
  apply(s: StudioSettings) {
    if (!this.g) return;
    const { ctx, shelf, dry, wet } = this.g;
    const now = ctx.currentTime;
    if (this.source) {
      this.anchorPos = this.position();
      this.anchorCtxTime = now;
      this.source.playbackRate.setValueAtTime(s.speed, now);
    }
    this.rate = s.speed;
    shelf.gain.setValueAtTime(s.bass, now);
    dry.gain.setValueAtTime(1 - s.reverb * 0.35, now);
    wet.gain.setValueAtTime(s.reverb * 0.5, now);
  }

  /** Current position in the original file's seconds. */
  position(): number {
    if (!this.source || !this.g) return this.anchorPos;
    return Math.min(this.endPos, this.anchorPos + (this.g.ctx.currentTime - this.anchorCtxTime) * this.rate);
  }

  stop() {
    if (this.source) {
      this.anchorPos = this.position();
      const src = this.source;
      this.source = null;
      try {
        src.stop();
      } catch {}
      src.disconnect();
    }
  }

  dispose() {
    this.stop();
    void this.g?.ctx.close().catch(() => {});
    this.g = null;
  }
}
