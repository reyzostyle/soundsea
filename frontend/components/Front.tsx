"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { audioUrl } from "@/lib/api";
import { fetchTrack } from "@/lib/fetchTrack";
import { Track } from "@/lib/types";
import { createSea, Sea } from "@/lib/sea";
import { DEMO_PEAKS, FAQ } from "@/lib/front";
import Trimmer from "./Trimmer";
import { ArrowUpIcon, PauseIcon, PlayIcon, XIcon } from "./Icons";
import { Chip } from "./ui";

const HORIZON = 0.5;
// played inside the tap itself, so the phone lets the real song start seconds later
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const NOTES = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];

const pill = "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-semibold transition active:scale-[0.97]";

export default function Front({ onOpen }: { onOpen: (opts?: { signIn?: boolean; keep?: { track: Track; position: number; playing: boolean } }) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seaRef = useRef<Sea | null>(null);
  const raftRef = useRef<HTMLDivElement>(null);
  const moonRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const [link, setLink] = useState("");
  const [state, setState] = useState<"calm" | "loading" | "song">("calm");
  const [track, setTrack] = useState<Track | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const stateRef = useRef({ state, since: 0 });
  if (stateRef.current.state !== state) stateRef.current = { state, since: performance.now() };

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sea = createSea(canvasRef.current!, HORIZON, still);
    seaRef.current = sea;
    const a = new Audio();
    a.crossOrigin = "anonymous"; // the song comes from another host, and the sea listens to it
    a.onplay = () => a.src.startsWith("http") && setPlaying(true);
    a.onpause = () => setPlaying(false);
    a.onended = () => setPlaying(false);
    audioRef.current = a;

    // the raft rides the water; the moon climbs while a song is on its way
    let frame = 0;
    let rise = 0;
    const move = () => {
      const raft = raftRef.current;
      const moon = moonRef.current;
      const box = canvasRef.current;
      if (raft && box && sea) {
        const { lift, tilt } = sea.float(box.clientWidth / 2, box.clientHeight * 0.66);
        raft.style.transform = `translate3d(0, ${-lift.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
      }
      if (moon) {
        const { state, since } = stateRef.current;
        const age = (performance.now() - since) / 1000;
        const to = state === "song" ? 1 : state === "loading" ? 0.75 * (1 - Math.exp(-age / 6)) : 0;
        rise += (to - rise) * (still ? 1 : 0.05);
        moon.style.transform = `translate3d(-50%, ${((1 - rise) * 46).toFixed(2)}%, 0)`;
      }
      frame = requestAnimationFrame(move);
    };
    move();
    return () => {
      cancelAnimationFrame(frame);
      sea?.destroy();
      a.pause();
      a.src = "";
      ctxRef.current?.ctx.close().catch(() => {});
      ctxRef.current = null;
    };
  }, []);

  const audioGraph = useCallback(() => {
    if (!ctxRef.current) {
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.7;
        ctx.createMediaElementSource(audioRef.current!).connect(analyser).connect(ctx.destination);
        ctxRef.current = { ctx, analyser };
      } catch {}
    }
    void ctxRef.current?.ctx.resume();
    return ctxRef.current;
  }, []);

  useEffect(() => {
    seaRef.current?.setAnalyser(playing ? (ctxRef.current?.analyser ?? null) : null);
  }, [playing]);

  const send = useCallback(
    async (text: string) => {
      if (!text.trim() || stateRef.current.state === "loading") return;
      setError(null);
      setState("loading");
      const a = audioRef.current!;
      audioGraph();
      a.src = SILENCE;
      a.play().catch(() => {});
      try {
        const t = await fetchTrack(text);
        setTrack(t);
        setState("song");
        setLink("");
        a.src = audioUrl(t.filename);
        a.play().catch(() => setPlaying(false));
        if (t.thumbnail) tintOf(t.thumbnail).then((c) => c && seaRef.current?.setTint(c));
      } catch (e) {
        setError(e instanceof Error ? e.message : "That didn't work.");
        setState("calm");
      }
    },
    [audioGraph]
  );

  // paste anywhere on the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text") ?? "";
      if (!/\w\.\w+\/\S/.test(text) || stateRef.current.state !== "calm") return;
      e.preventDefault();
      setLink(text);
      void send(text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [send]);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setLink(text);
      void send(text);
    } catch {}
  };

  // touch the water: a ring, and a soft note
  const touchWater = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (y < r.height * HORIZON) return;
    seaRef.current?.drop(x, y, 1);
    if (playing) return;
    const g = audioGraph();
    if (!g) return;
    const now = g.ctx.currentTime;
    const osc = g.ctx.createOscillator();
    const gain = g.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = NOTES[Math.min(NOTES.length - 1, Math.floor((x / r.width) * NOTES.length))];
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
    osc.connect(gain).connect(g.ctx.destination);
    osc.start(now);
    osc.stop(now + 1.9);
  };
  const lastDrop = useRef(0);
  const hoverWater = (e: React.PointerEvent) => {
    const now = performance.now();
    if (now - lastDrop.current < 130) return;
    lastDrop.current = now;
    const r = canvasRef.current!.getBoundingClientRect();
    const y = e.clientY - r.top;
    if (y > r.height * HORIZON) seaRef.current?.drop(e.clientX - r.left, y, 0.28);
  };

  const toggle = () => {
    const a = audioRef.current!;
    audioGraph();
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  };

  const keep = () => track && onOpen({ keep: { track, position: audioRef.current?.currentTime ?? 0, playing } });

  return (
    <div className="bg-black text-white selection:bg-white selection:text-black">
      <section className="relative h-svh min-h-[560px] overflow-hidden" onPointerDown={touchWater} onPointerMove={hoverWater}>
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />

        {/* the sky: everything above the waterline, the moon is cut off by it */}
        <div className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden" style={{ height: `${HORIZON * 100}%` }}>
          <div ref={moonRef} className="absolute bottom-0 left-1/2 aspect-square w-[min(30vh,46vw)]" style={{ transform: "translate3d(-50%,46%,0)" }}>
            <span className={`absolute -inset-1/3 rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,.26),transparent)] transition-opacity duration-1000 ${state === "loading" ? "animate-pulse" : ""}`} />
            <button
              onClick={toggle}
              disabled={!track}
              aria-label={playing ? "Pause" : "Play"}
              className="group pointer-events-auto relative h-full w-full overflow-hidden rounded-full bg-white disabled:pointer-events-none"
            >
              {track?.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={track.thumbnail} alt="" className="anim-fade h-full w-full object-cover" />
              )}
              {track && (
                <span className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${playing ? "opacity-0 group-hover:opacity-100" : ""}`}>
                  {playing ? <PauseIcon className="h-10 w-10" /> : <PlayIcon className="h-10 w-10" />}
                </span>
              )}
            </button>
          </div>
        </div>

        <header className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] md:px-8">
          <span className="text-lg font-medium tracking-tight">SoundSea</span>
          <button onClick={() => onOpen({ signIn: true })} className={`${pill} bg-white/10 backdrop-blur hover:bg-white/16`}>
            Sign in
          </button>
        </header>

        <h1
          className={`pointer-events-none absolute inset-x-0 top-[13%] px-6 text-center text-[clamp(2.4rem,7.2vw,5.25rem)] leading-[1.02] font-medium tracking-[-0.035em] text-balance transition-opacity duration-700 ${
            state === "song" ? "opacity-0" : ""
          }`}
        >
          Any link is a song.
        </h1>

        <div className="absolute inset-x-0 top-[66%] -translate-y-1/2 px-5" onPointerDown={(e) => e.stopPropagation()}>
          <div ref={raftRef} className="mx-auto max-w-md will-change-transform">
            {track ? (
              <div className="anim-fade flex h-16 items-center gap-2 rounded-full bg-black/75 pr-2 pl-6 ring-1 ring-white/20 backdrop-blur-md">
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{track.title}</span>
                <button
                  onClick={() => {
                    audioRef.current?.pause();
                    setTrack(null);
                    setState("calm");
                    seaRef.current?.setTint([1, 1, 1]);
                  }}
                  aria-label="Another link"
                  className="rounded-full p-2 text-white/60 hover:text-white"
                >
                  <XIcon className="h-5 w-5" />
                </button>
                <button onClick={keep} className={`${pill} h-12 bg-white text-black hover:bg-white/90`}>
                  Keep it
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(link);
                }}
                className={`flex h-16 items-center gap-1 rounded-full bg-black/75 pr-2 ring-1 ring-white/20 backdrop-blur-md transition-shadow focus-within:ring-white/45 ${
                  state === "loading" ? "shimmer" : ""
                }`}
              >
                <input
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={link}
                  readOnly={state === "loading"}
                  onChange={(e) => {
                    setLink(e.target.value);
                    const box = canvasRef.current!;
                    seaRef.current?.drop(box.clientWidth / 2, box.clientHeight * 0.66, 0.5);
                  }}
                  placeholder="Paste a link"
                  aria-label="YouTube, TikTok, SoundCloud or Spotify link"
                  className="h-full min-w-0 flex-1 rounded-l-full bg-transparent pl-6 text-base outline-none placeholder:text-white/50"
                />
                {state === "loading" ? null : link.trim() ? (
                  <button type="submit" aria-label="Play" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-black">
                    <ArrowUpIcon className="h-5 w-5" />
                  </button>
                ) : (
                  <button type="button" onClick={paste} className={`${pill} h-12 bg-white text-black hover:bg-white/90`}>
                    Paste
                  </button>
                )}
              </form>
            )}
          </div>
          <p role="status" className="mx-auto mt-5 max-w-sm text-center text-sm text-balance text-white/80 [text-shadow:0_0_12px_#000,0_0_4px_#000]">
            {error}
          </p>
        </div>

        <div
          className="absolute inset-x-0 bottom-[max(1.75rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <p className="rounded-full bg-black/80 px-4 py-1.5 text-sm font-medium text-white/80 shadow-[0_0_24px_14px_rgba(0,0,0,.8)]">YouTube · TikTok · SoundCloud · Spotify</p>
          <button onClick={() => (track ? keep() : onOpen())} className={`${pill} bg-black/60 ring-1 ring-white/20 backdrop-blur hover:bg-white/15`}>
            Start listening
          </button>
        </div>
      </section>

      <CutSection />
      <LockSection />

      <section className="mx-auto max-w-2xl px-6 py-24 md:py-36">
        {FAQ.map((f) => (
          <details key={f.q} className="group border-b border-white/12 py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium tracking-tight [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden className="text-2xl font-light text-white/50 transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 max-w-xl leading-relaxed text-pretty text-white/65">{f.a}</p>
          </details>
        ))}
      </section>

      <footer className="flex flex-col items-center gap-14 px-6 pt-8 pb-10">
        <button onClick={() => onOpen()} className={`${pill} h-14 bg-white px-8 text-base text-black hover:bg-white/90`}>
          Start listening
        </button>
        <div className="flex w-full max-w-5xl justify-between text-sm text-white/45">
          <span>SoundSea</span>
          <a href="https://discord.gg/VPQ3xncf5Q" target="_blank" rel="noopener noreferrer" className="hover:text-white">
            Discord
          </a>
        </div>
      </footer>
    </div>
  );
}

const heading = "text-center text-[clamp(2rem,5vw,3.75rem)] leading-[1.05] font-medium tracking-[-0.03em] text-balance";

function CutSection() {
  const [cut, setCut] = useState({ start: 41, end: 118 });
  const [mode, setMode] = useState("Original");
  const head = useRef(41);
  return (
    <section className="mx-auto max-w-4xl px-4 py-24 [--c-app:#000] [--c-ink:#f5f5f5] md:py-36">
      <h2 className={heading}>Keep only the good part.</h2>
      <div className="mt-14">
        <Trimmer
          peaks={DEMO_PEAKS}
          duration={174}
          start={cut.start}
          end={cut.end}
          playing={false}
          getPlayhead={() => head.current}
          onTrim={(start, end) => {
            head.current = Math.min(Math.max(head.current, start), end);
            setCut({ start, end });
          }}
          onSeek={(t) => {
            head.current = t;
            setCut((c) => ({ ...c }));
          }}
          className="h-44 md:h-56"
        />
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        {["Original", "Sped up", "Slowed", "Slowed + reverb", "Bass boosted"].map((m) => (
          <Chip key={m} on={mode === m} onClick={() => setMode(m)}>
            {m}
          </Chip>
        ))}
      </div>
    </section>
  );
}

function LockSection() {
  return (
    <section className="px-6 py-24 md:py-36">
      <h2 className={heading}>Screen locked. No signal. Still playing.</h2>
      <div className="relative mx-auto mt-14 h-[430px] max-w-[330px] overflow-hidden [mask-image:linear-gradient(#000_72%,transparent)]" aria-hidden>
        <div className="h-[640px] rounded-[54px] bg-[radial-gradient(120%_70%_at_50%_0%,#3a3d46,#0c0d10_70%)] p-2 ring-1 ring-white/25">
          <div className="flex h-full flex-col items-center rounded-[46px] px-4 pt-5">
            <span className="h-7 w-24 rounded-full bg-black" />
            <span className="mt-8 text-base font-medium text-white/80">No Service</span>
            <span className="text-[84px] leading-none font-medium tracking-tight tabular-nums">6:42</span>
            <div className="mt-10 w-full rounded-3xl bg-white/14 p-4 backdrop-blur">
              <div className="flex items-center gap-3">
                <span className="h-12 w-12 shrink-0 rounded-xl bg-[radial-gradient(circle_at_50%_60%,#fff_0_34%,#1b1d22_36%)]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">Night drive</span>
                  <span className="block text-xs text-white/60">SoundSea</span>
                </span>
                <span className="eq text-white"><i /><i /><i /></span>
              </div>
              <span className="mt-4 block h-1 overflow-hidden rounded-full bg-white/20">
                <span className="block h-full w-2/5 bg-white" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** the strongest colour of a cover, bright enough to light the water */
async function tintOf(src: string): Promise<[number, number, number] | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let sum = [0, 0, 0];
    let total = 0;
    for (let i = 0; i < d.length; i += 4) {
      const max = Math.max(d[i], d[i + 1], d[i + 2]);
      const w = (max - Math.min(d[i], d[i + 1], d[i + 2])) * max + 1;
      sum = sum.map((v, k) => v + d[i + k] * w);
      total += w;
    }
    const rgb = sum.map((v) => v / total);
    const max = Math.max(...rgb, 1);
    return rgb.map((v) => 0.2 + 0.8 * (v / max)) as [number, number, number];
  } catch {
    return null;
  }
}
