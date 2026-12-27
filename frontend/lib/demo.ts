// The four songs of the front page. They are ours, written as notes and rendered in the
// browser when someone gets to them, so there is nothing to download and nobody's
// rights to mind.

export type DemoSong = { title: string; from: string; hue: number; bpm: number; chords: number[][]; steps: number[]; swing: number };

// chords are MIDI notes, two bars each; steps pick notes of the chord for the melody
export const SONGS: DemoSong[] = [
  { title: "Night drive", from: "TikTok", hue: 14, bpm: 96, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 65]], steps: [0, 2, 3, 2, 1, 3, 2, 3], swing: 0 },
  { title: "Last set", from: "SoundCloud", hue: 268, bpm: 124, chords: [[52, 59, 62, 67], [48, 55, 59, 64], [55, 59, 62, 66], [50, 57, 62, 66]], steps: [3, 0, 2, 3, 0, 2, 3, 1], swing: 0 },
  { title: "4 AM", from: "YouTube", hue: 158, bpm: 80, chords: [[50, 57, 60, 65], [55, 58, 62, 65], [48, 55, 58, 64], [53, 57, 60, 64]], steps: [0, 1, 2, 3, 2, 1, 3, 2], swing: 0.12 },
  { title: "Undertow", from: "TikTok", hue: 42, bpm: 108, chords: [[54, 57, 61, 64], [50, 57, 61, 66], [57, 61, 64, 68], [52, 59, 64, 68]], steps: [3, 2, 0, 2, 3, 1, 2, 0], swing: 0.06 },
];
const BARS = 16;
export const lengthOf = (s: DemoSong) => (BARS * 4 * 60) / s.bpm;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const made = new Map<DemoSong, Promise<AudioBuffer>>();

export function renderSong(s: DemoSong): Promise<AudioBuffer> {
  let song = made.get(s);
  if (!song) made.set(s, (song = render(s)));
  return song;
}

function render(s: DemoSong): Promise<AudioBuffer> {
  const RATE = 32000;
  const beat = 60 / s.bpm;
  const ctx = new OfflineAudioContext(1, Math.ceil(lengthOf(s) * RATE), RATE);
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -14;
  out.ratio.value = 4;
  const level = ctx.createGain();
  level.gain.value = 0.8;
  out.connect(level).connect(ctx.destination);

  const tone = (type: OscillatorType, freq: number, at: number, len: number, vol: number, attack: number, to: AudioNode, detune = 0) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + attack);
    g.gain.setValueAtTime(vol, Math.max(at + attack, at + len * 0.55));
    g.gain.linearRampToValueAtTime(0, at + len);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + len);
    return { o, g };
  };
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.setValueAtTime(500, 0);
  soft.frequency.linearRampToValueAtTime(1500, beat * 16);
  soft.connect(out);
  const crisp = ctx.createBiquadFilter();
  crisp.type = "highpass";
  crisp.frequency.value = 7000;
  crisp.connect(out);
  const hiss = ctx.createBuffer(1, RATE * 0.08, RATE);
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5);

  for (let bar = 0; bar < BARS; bar++) {
    const t = bar * 4 * beat;
    const chord = s.chords[Math.floor(bar / 2) % 4];
    // quiet start, beat, a breath, everything, the way out
    const full = (bar >= 4 && bar < 8) || (bar >= 9 && bar < 15);
    const loud = bar >= 9 && bar < 15 ? 1 : 0.8;
    if (bar % 2 === 0)
      for (const n of chord) {
        tone("sawtooth", hz(n), t, beat * 8, 0.035, 0.25, soft, -7);
        tone("sawtooth", hz(n), t, beat * 8, 0.035, 0.25, soft, 7);
      }
    for (let i = 0; i < 8; i++) {
      const at = t + (i / 2 + (i % 2 ? s.swing : 0)) * beat;
      if (bar >= 1) tone("triangle", hz(chord[s.steps[i]] + 12), at, beat * 0.9, 0.1 * loud, 0.006, out);
      if (full) {
        tone("sine", hz(chord[0] - 12), at, beat * 0.42, i % 2 ? 0.2 : 0.12, 0.008, out);
        const h = ctx.createBufferSource();
        const g = ctx.createGain();
        h.buffer = hiss;
        g.gain.value = i % 2 ? 0.22 : 0.1;
        h.connect(g).connect(crisp);
        h.start(at);
      }
    }
    if (full)
      for (let i = 0; i < 4; i++) {
        const at = t + i * beat;
        const { o } = tone("sine", 130, at, 0.26, 0.55 * loud, 0.003, out);
        o.frequency.setValueAtTime(130, at);
        o.frequency.exponentialRampToValueAtTime(46, at + 0.09);
      }
  }
  return ctx.startRendering();
}
