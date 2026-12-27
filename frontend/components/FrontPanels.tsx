"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SONGS, lengthOf } from "@/lib/demo";
import { Demo } from "@/lib/useDemo";
import { SPEEDS } from "@/lib/studio";
import { formatTime } from "@/lib/format";
import { FAQ } from "@/lib/front";
import Trimmer from "./Trimmer";
import { LogoMark, NextIcon, PauseIcon, PlayIcon, PrevIcon } from "./Icons";
import { Equalizer, Segmented } from "./ui";

const panel = "relative overflow-hidden rounded-[32px] bg-white/[0.055] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,.1)] md:p-9";
const heading = "text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.05] font-semibold tracking-[-0.035em] text-balance";

/** a made-up cover: the mark in a colour of its own */
function Cover({ hue, className, children }: { hue: number; className: string; children?: React.ReactNode }) {
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden ${className}`} style={{ background: `linear-gradient(150deg, hsl(${hue} 62% 58%), hsl(${hue + 26} 58% 24%))` }}>
      {children ?? <LogoMark className="h-3/5 w-3/5 text-white" />}
    </span>
  );
}

export function CutPanel({ demo }: { demo: Demo }) {
  const box = useRef<HTMLDivElement>(null);
  const { prepare } = demo;
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      prepare();
    });
    io.observe(box.current!);
    return () => io.disconnect();
  }, [prepare]);
  return (
    <div id="cut" ref={box} className={`${panel} scroll-mt-4 md:col-span-2`}>
      <div className="flex items-end justify-between gap-6">
        <h2 className={heading}>Keep only the good part</h2>
        <span className="text-2xl font-medium tabular-nums md:text-4xl">{formatTime((demo.cut.end - demo.cut.start) / SPEEDS[demo.speed])}</span>
      </div>
      <div className="-mx-3 mt-4 md:mt-6">
        <Trimmer
          peaks={demo.peaks}
          duration={demo.length}
          start={demo.cut.start}
          end={demo.cut.end}
          playing={demo.playing}
          getPlayhead={demo.position}
          onTrim={demo.trim}
          onTrimEnd={demo.trimmed}
          onSeek={demo.seek}
          className="h-40 md:h-52"
        />
      </div>
      <div className="mx-auto mt-6 flex max-w-lg items-center gap-3">
        <button onClick={demo.toggle} aria-label={demo.playing ? "Pause" : "Play"} className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
          {demo.playing ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
        </button>
        <Segmented
          wide
          value={demo.speed}
          onChange={demo.setSpeed}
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

export function LockPanel({ demo }: { demo: Demo }) {
  const line = useRef<HTMLSpanElement>(null);
  const { position, playing, cut } = demo;
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const done = (position() - cut.start) / Math.max(0.1, cut.end - cut.start);
      if (line.current) line.current.style.transform = `scaleX(${Math.min(1, Math.max(0, done))})`;
      if (playing) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [position, playing, cut]);
  const key = "flex h-14 w-14 items-center justify-center rounded-full hover:bg-white/8";
  return (
    <div id="offline" className={`${panel} flex scroll-mt-4 flex-col justify-between gap-10`}>
      <h2 className={heading}>Plays in your pocket, even with no signal</h2>
      <div className="rounded-[28px] bg-white/[0.07] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,.12)]">
        <div className="flex items-center gap-3.5">
          <Cover hue={demo.song.hue} className="h-14 w-14 rounded-2xl" />
          <span className="min-w-0 flex-1 truncate font-semibold">{demo.song.title}</span>
          <Equalizer playing={playing} className={playing ? "text-accent" : "text-white/40"} />
        </div>
        <span className="mt-5 block h-1.5 overflow-hidden rounded-full bg-white/15">
          <span ref={line} className="block h-full origin-left rounded-full bg-accent" style={{ transform: "scaleX(0)" }} />
        </span>
        <div className="mt-3 flex items-center justify-center gap-5">
          <button className={key} aria-label="Previous track" onClick={() => demo.pick(demo.at - 1)}>
            <PrevIcon className="h-8 w-8" />
          </button>
          <button className={key} aria-label={playing ? "Pause" : "Play"} onClick={demo.toggle}>
            {playing ? <PauseIcon className="h-10 w-10" /> : <PlayIcon className="h-10 w-10" />}
          </button>
          <button className={key} aria-label="Next track" onClick={() => demo.pick(demo.at + 1)}>
            <NextIcon className="h-8 w-8" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function LibraryPanel({ demo }: { demo: Demo }) {
  return (
    <div id="library" className={`${panel} flex scroll-mt-4 flex-col justify-between gap-8`}>
      <h2 className={heading}>One library for all of it</h2>
      <ul className="-mx-2">
        {SONGS.map((s, i) => {
          const on = demo.at === i;
          return (
            <li key={s.title}>
              <button
                onClick={() => (on ? demo.toggle() : demo.pick(i))}
                className={`group flex w-full items-center gap-3.5 rounded-2xl p-2 text-left hover:bg-white/8 ${on ? "bg-white/8" : ""}`}
              >
                <Cover hue={s.hue} className="h-12 w-12 rounded-xl">
                  {on && demo.playing ? (
                    <Equalizer playing className="text-white" />
                  ) : (
                    <PlayIcon className="h-6 w-6 text-white" />
                  )}
                </Cover>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{s.title}</span>
                  <span className="block text-sm text-white/55">{s.from}</span>
                </span>
                <span className="text-sm text-white/55 tabular-nums">{formatTime(lengthOf(s))}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Question({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-b border-white/10">
      <h3>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={id}
          className="flex w-full items-center justify-between gap-6 py-5 text-left text-lg font-medium tracking-tight active:!scale-100"
        >
          {q}
          <span aria-hidden className={`relative h-4 w-4 shrink-0 transition-transform duration-400 ease-[var(--spring)] ${open ? "rotate-45" : ""}`}>
            <span className="absolute top-1/2 left-0 h-0.5 w-full -translate-y-1/2 rounded-full bg-white/70" />
            <span className="absolute top-0 left-1/2 h-full w-0.5 -translate-x-1/2 rounded-full bg-white/70" />
          </span>
        </button>
      </h3>
      <div
        id={id}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-400 ease-[var(--spring)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="overflow-hidden">
          <p className="max-w-xl pb-6 leading-relaxed text-pretty text-white/65">{a}</p>
        </div>
      </div>
    </div>
  );
}

/** two independent columns: opening one question never moves the one beside it */
export function Questions() {
  const half = Math.ceil(FAQ.length / 2);
  return (
    <section id="questions" className="mx-auto grid max-w-6xl scroll-mt-4 items-start gap-x-12 px-5 py-14 md:grid-cols-2 md:px-8 md:py-20">
      {[FAQ.slice(0, half), FAQ.slice(half)].map((list, i) => (
        <div key={i}>
          {list.map((f) => (
            <Question key={f.q} {...f} />
          ))}
        </div>
      ))}
    </section>
  );
}

type FooterLink = { label: string; to?: string; href?: string; run?: () => void };

export function Footer({ onOpen, onSignIn }: { onOpen: () => void; onSignIn: () => void }) {
  const columns: { head: string; links: FooterLink[] }[] = [
    { head: "Player", links: [{ label: "Start listening", run: onOpen }, { label: "Sign in", run: onSignIn }] },
    {
      head: "Page",
      links: [
        { label: "Studio", to: "cut" },
        { label: "Offline", to: "offline" },
        { label: "Library", to: "library" },
        { label: "Questions", to: "questions" },
      ],
    },
    {
      head: "Plays links from",
      links: [
        { label: "TikTok", href: "https://www.tiktok.com" },
        { label: "YouTube", href: "https://www.youtube.com" },
        { label: "YouTube Music", href: "https://music.youtube.com" },
        { label: "SoundCloud", href: "https://soundcloud.com" },
      ],
    },
    { head: "Community", links: [{ label: "Discord", href: "https://discord.gg/VPQ3xncf5Q" }] },
  ];
  const link = "text-[15px] text-white/65 hover:text-white";
  return (
    <footer className="overflow-hidden border-t border-white/10">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-5 pt-14 pb-12 md:grid-cols-4 md:px-8">
        {columns.map((c) => (
          <div key={c.head}>
            <p className="mb-4 text-sm font-medium">{c.head}</p>
            <ul className="space-y-2.5">
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.href ? (
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className={link}>
                      {l.label}
                    </a>
                  ) : (
                    <button onClick={l.run ?? (() => document.getElementById(l.to!)?.scrollIntoView({ behavior: "smooth" }))} className={link}>
                      {l.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mx-auto max-w-6xl px-5 text-sm text-white/45 md:px-8">© {new Date().getFullYear()} SOUNDSEA</p>
      <p
        aria-hidden
        className="pointer-events-none mt-4 -mb-[0.13em] bg-[linear-gradient(rgba(255,255,255,.13),rgba(255,255,255,.02))] bg-clip-text text-center text-[17.4vw] leading-[0.82] font-semibold tracking-[-0.055em] whitespace-nowrap text-transparent select-none"
      >
        SOUNDSEA
      </p>
    </footer>
  );
}
