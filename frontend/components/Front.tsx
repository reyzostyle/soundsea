"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { audioUrl } from "@/lib/api";
import { fetchTrack } from "@/lib/fetchTrack";
import { Track } from "@/lib/types";
import { createSea, Sea } from "@/lib/sea";
import { DEMO_PEAKS, FAQ, SLOGAN } from "@/lib/front";
import { SPEEDS, SpeedName } from "@/lib/studio";
import { formatTime } from "@/lib/format";
import Trimmer from "./Trimmer";
import { ArrowUpIcon, LogoMark, NextIcon, PauseIcon, PlayIcon, PrevIcon, XIcon } from "./Icons";
import { Equalizer, Segmented } from "./ui";

const HORIZON = 0.44;
const RAFT = 0.6; // where the paste field floats
// played inside the tap itself, so the phone lets the real song start seconds later
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const NOTES = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];

const pill = "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-semibold transition active:scale-[0.97]";
const main = `${pill} bg-accent text-on-brand hover:bg-brand-hover`;

export default function Front({ onOpen }: { onOpen: (opts?: { signIn?: boolean; keep?: { track: Track; position: number; playing: boolean } }) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seaRef = useRef<Sea | null>(null);
  const raftRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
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

    // the raft rides the water
    let frame = 0;
    const move = () => {
      const raft = raftRef.current;
      const box = canvasRef.current;
      if (raft && box && sea) {
        const { lift, tilt } = sea.float(box.clientWidth / 2, box.clientHeight * RAFT);
        raft.style.transform = `translate3d(0, ${-lift.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
      }
      if (lineRef.current && a.duration) lineRef.current.style.transform = `scaleX(${a.currentTime / a.duration})`;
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

  const another = () => {
    audioRef.current?.pause();
    setTrack(null);
    setState("calm");
    seaRef.current?.setTint(null);
  };

  return (
    // the page is a dive: sky, water, then darker the further down you go
    <div className="night bg-[linear-gradient(#03101f_0,#03101f_100svh,#020912_70%,#000)] text-white selection:bg-accent selection:text-black">
      <section className="relative h-svh min-h-[600px] overflow-hidden bg-[linear-gradient(#000,#020a14_44%)]" onPointerDown={touchWater} onPointerMove={hoverWater}>
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />

        <header className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] md:px-8">
          <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <LogoMark className="h-7 w-7 text-accent" />
            SoundSea
          </span>
          <button onClick={() => onOpen({ signIn: true })} className={`${pill} glass`}>
            Sign in
          </button>
        </header>

        <h1 className="pointer-events-none absolute inset-x-0 top-[28%] mx-auto max-w-5xl -translate-y-1/2 px-6 text-center text-[clamp(2.75rem,7.6vw,6rem)] leading-[0.98] font-semibold tracking-[-0.045em] text-balance">
          {SLOGAN}
        </h1>

        <div className="absolute inset-x-0 -translate-y-1/2 px-4" style={{ top: `${RAFT * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
          <div ref={raftRef} className="mx-auto max-w-lg will-change-transform">
            {track ? (
              <div key="song" className="anim-pop glass overflow-hidden rounded-[30px] p-3">
                <div className="flex items-center gap-3">
                  <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[20px] bg-white/10">
                    {track.thumbnail && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={track.thumbnail} alt="" className="h-full w-full object-cover" />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                      {playing ? <PauseIcon className="h-7 w-7" /> : <PlayIcon className="h-7 w-7" />}
                    </span>
                  </button>
                  <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-medium">{track.title}</span>
                  <button onClick={another} aria-label="Another link" className="rounded-full p-2 text-white/65 hover:text-white">
                    <XIcon className="h-5 w-5" />
                  </button>
                  <button onClick={keep} className={`${main} h-12`}>
                    Keep it
                  </button>
                </div>
                <span className="mx-1 mt-3 block h-1 overflow-hidden rounded-full bg-white/15">
                  <span ref={lineRef} className="block h-full origin-left rounded-full bg-accent" style={{ transform: "scaleX(0)" }} />
                </span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(link);
                }}
                className={`glass relative flex h-[68px] items-center gap-1 overflow-hidden rounded-full pr-2.5 ${state === "loading" ? "shimmer" : ""}`}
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
                    seaRef.current?.drop(box.clientWidth / 2, box.clientHeight * RAFT, 0.5);
                  }}
                  placeholder="Paste a link"
                  aria-label="TikTok, YouTube or SoundCloud link"
                  className="h-full min-w-0 flex-1 bg-transparent pl-7 text-[17px] outline-none placeholder:text-white/70"
                />
                {state === "loading" ? null : link.trim() ? (
                  <button type="submit" aria-label="Play" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-brand">
                    <ArrowUpIcon className="h-5 w-5" />
                  </button>
                ) : (
                  <button type="button" onClick={paste} className={`${main} h-12 px-6`}>
                    Paste
                  </button>
                )}
              </form>
            )}
          </div>
          <p role="status" className="mx-auto mt-6 max-w-sm text-center text-sm font-medium text-balance text-white">
            {error ?? "TikTok, YouTube, SoundCloud"}
          </p>
        </div>

        <div className="absolute inset-x-0 bottom-[max(2rem,env(safe-area-inset-bottom))] flex justify-center" onPointerDown={(e) => e.stopPropagation()}>
          <button onClick={() => (track ? keep() : onOpen())} className={`${pill} glass h-12 px-6`}>
            Start listening
          </button>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-3 px-3 pt-6 md:grid-cols-2 md:gap-4 md:px-6 md:pt-10">
        <CutPanel />
        <LockPanel />
        <LibraryPanel />
      </section>

      <section className="mx-auto grid max-w-6xl gap-x-12 px-5 py-14 md:grid-cols-2 md:px-8 md:py-20">
        {FAQ.map((f) => (
          <details key={f.q} className="group border-b border-white/12 py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium tracking-tight [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden className="text-2xl font-light text-accent transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 max-w-xl leading-relaxed text-pretty text-white/70">{f.a}</p>
          </details>
        ))}
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 pb-10 text-sm text-white/60 md:px-8">
        <span className="flex items-center gap-2.5 text-base font-semibold text-white">
          <LogoMark className="h-6 w-6 text-accent" />
          SoundSea
        </span>
        <a href="https://discord.gg/VPQ3xncf5Q" target="_blank" rel="noopener noreferrer" className="hover:text-white">
          Discord
        </a>
        <button onClick={() => onOpen()} className={`${main} h-12 px-6 max-md:w-full`}>
          Start listening
        </button>
      </footer>
    </div>
  );
}

const panel = "relative overflow-hidden rounded-[32px] bg-[linear-gradient(160deg,rgba(34,184,255,.2),rgba(34,184,255,.05)_55%)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,.16),inset_0_0_0_1px_rgba(255,255,255,.06)] md:p-9";
const heading = "text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.05] font-semibold tracking-[-0.035em] text-balance";

function CutPanel() {
  const [cut, setCut] = useState({ start: 41, end: 118 });
  const [speed, setSpeed] = useState<SpeedName>("normal");
  const head = useRef(41);
  return (
    <div className={`${panel} md:col-span-2`}>
      <div className="flex items-end justify-between gap-6">
        <h2 className={heading}>Keep only the good part.</h2>
        <span className="text-2xl font-medium text-accent tabular-nums md:text-4xl">{formatTime((cut.end - cut.start) / SPEEDS[speed])}</span>
      </div>
      <div className="-mx-3 mt-4 md:mt-6">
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
          className="h-40 md:h-52"
        />
      </div>
      <div className="mx-auto mt-6 max-w-md">
        <Segmented
          wide
          value={speed}
          onChange={setSpeed}
          options={[
            { value: "slowed", label: "Slowed" },
            { value: "normal", label: "Normal" },
            { value: "fast", label: "Sped up" },
          ]}
        />
      </div>
    </div>
  );
}

/** a made-up cover: the mark's waves in one of the sea's colours */
function Cover({ hue, className }: { hue: number; className: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden ${className}`} style={{ background: `linear-gradient(150deg, hsl(${hue} 90% 62%), hsl(${hue + 24} 85% 28%))` }}>
      <LogoMark className="h-3/5 w-3/5 text-white" />
    </span>
  );
}

function LockPanel() {
  return (
    <div className={`${panel} flex flex-col justify-between gap-10`}>
      <h2 className={heading}>Plays in your pocket, even with no signal.</h2>
      <div className="glass rounded-[28px] p-5" aria-hidden>
        <div className="flex items-center gap-3.5">
          <Cover hue={204} className="h-14 w-14 rounded-2xl" />
          <span className="min-w-0 flex-1 truncate font-semibold">Night drive (slowed)</span>
          <Equalizer playing className="text-accent" />
        </div>
        <span className="mt-5 block h-1.5 overflow-hidden rounded-full bg-white/20">
          <span className="block h-full w-2/5 rounded-full bg-white" />
        </span>
        <div className="mt-5 flex items-center justify-center gap-10">
          <PrevIcon className="h-8 w-8" />
          <PauseIcon className="h-10 w-10" />
          <NextIcon className="h-8 w-8" />
        </div>
      </div>
    </div>
  );
}

const ROWS = [
  { title: "Night drive (slowed)", from: "TikTok", time: 134, hue: 204 },
  { title: "Last set", from: "SoundCloud", time: 171, hue: 178 },
  { title: "4 AM (sped up + reverb)", from: "YouTube", time: 98, hue: 226 },
  { title: "Undertow", from: "TikTok", time: 61, hue: 252 },
];

function LibraryPanel() {
  return (
    <div className={`${panel} flex flex-col justify-between gap-8`}>
      <h2 className={heading}>One library for all of it.</h2>
      <ul className="-mx-2" aria-hidden>
        {ROWS.map((r, i) => (
          <li key={r.title} className={`flex items-center gap-3.5 rounded-2xl p-2 ${i ? "" : "bg-white/8"}`}>
            <Cover hue={r.hue} className="h-12 w-12 rounded-xl" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{r.title}</span>
              <span className="block text-sm text-white/60">{r.from}</span>
            </span>
            <span className="text-sm text-white/60 tabular-nums">{formatTime(r.time)}</span>
          </li>
        ))}
      </ul>
    </div>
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
