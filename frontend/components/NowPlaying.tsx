"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { PlayOrder, RepeatMode, Track } from "@/lib/types";
import TrackCover from "./TrackCover";
import Glow from "./Glow";
import { orderLabel, repeatLabel } from "./PlayerBar";
import { Clock, SeekBar } from "./SeekBar";
import { ui } from "@/lib/ui";
import { ChevronDownIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, RepeatOneIcon, ScissorsIcon, ShuffleIcon, UpwardIcon } from "./Icons";

// The full-screen player, for phones. The cover grows out of the bar at the bottom, the
// rest rises after it; a swipe down puts it all back. Only position and opacity move and
// nothing here is blurred, so a phone can keep up.

const SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export default function NowPlaying({
  track,
  isPlaying,
  repeat,
  order,
  onClose: gone,
  onStudio,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onCycleRepeat,
  onCycleOrder,
}: {
  track: Track;
  isPlaying: boolean;
  repeat: RepeatMode;
  order: PlayOrder;
  onClose: () => void;
  onStudio: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onCycleRepeat: () => void;
  onCycleOrder: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);

  // where the cover sits in the bar, as a transform of the big one
  const small = () => {
    const from = document.querySelector("[data-bar-cover]")?.getBoundingClientRect();
    const to = cover.current?.getBoundingClientRect();
    if (!from || !to || !to.width) return null;
    return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`;
  };

  useLayoutEffect(() => {
    if (calm()) return;
    const at = small();
    glass.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
    if (at) cover.current?.animate([{ transform: at }, { transform: "none" }], { duration: 520, easing: SPRING });
    root.current?.querySelectorAll("[data-rise]").forEach((el, i) =>
      el.animate([{ opacity: 0, transform: "translateY(48px)" }, { opacity: 1, transform: "none" }], {
        duration: 480,
        delay: 60 + i * 35,
        easing: SPRING,
        fill: "backwards",
      })
    );
  }, []);

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (calm()) return gone();
    const opts = { duration: 340, easing: SPRING, fill: "forwards" as const };
    const at = small();
    root.current?.querySelectorAll("[data-rise]").forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(40px)" }], { ...opts, duration: 200 }));
    if (at) cover.current?.animate([{ transform: "none" }, { transform: at }], opts);
    const last = glass.current!.animate([{ opacity: getComputedStyle(glass.current!).opacity }, { opacity: 0 }], opts);
    last.onfinish = gone;
  }, [gone]);

  // pull down to put it away
  const drag = useRef<{ y: number; t: number; on: boolean } | null>(null);
  const pull = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("input") || leaving.current) return;
      drag.current = { y: e.clientY, t: performance.now(), on: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dy = Math.max(0, e.clientY - d.y);
      if (!d.on && dy > 10) {
        d.on = true;
        root.current!.setPointerCapture(e.pointerId);
      }
      if (!d.on) return;
      body.current!.style.transform = `translateY(${dy}px)`;
      glass.current!.style.opacity = String(Math.max(0.15, 1 - dy / 700));
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.on) return;
      const dy = e.clientY - d.y;
      const fast = dy / Math.max(1, performance.now() - d.t) > 0.6;
      if (dy > 130 || (fast && dy > 40)) return close();
      const el = body.current!;
      el.animate([{ transform: el.style.transform }, { transform: "none" }], { duration: 380, easing: SPRING });
      el.style.transform = "";
      glass.current!.style.opacity = "";
    },
    onPointerCancel: () => {
      drag.current = null;
      if (leaving.current) return;
      body.current!.style.transform = "";
      glass.current!.style.opacity = "";
    },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div ref={root} {...pull} role="dialog" aria-modal="true" aria-label="Player" className="fixed inset-0 z-[70] touch-none overflow-hidden select-none">
      <div ref={glass} className="absolute inset-0 bg-app will-change-[opacity]">
        <Glow src={track.thumbnail} />
      </div>
      <div ref={body} className="relative flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div data-rise className="flex items-center justify-between px-4 py-3">
        <button onClick={close} aria-label="Close player" className={ui.btnIcon}>
          <ChevronDownIcon className="h-6 w-6" />
        </button>
        <button onClick={onStudio} aria-label="Open in Studio" className={ui.btnIcon}>
          <ScissorsIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-8 px-6">
        <div ref={cover} className="mx-auto aspect-square w-full max-w-sm origin-top-left will-change-transform">
          <TrackCover track={track} className="h-full w-full rounded-3xl shadow-2xl" />
        </div>

        <div data-rise>
          <h1 className="line-clamp-2 text-xl leading-snug font-medium tracking-tight text-balance">{track.title}</h1>
        </div>

        <div data-rise>
          <SeekBar track={track} onSeek={onSeek} className="h-5 w-full" />
          <div className="mt-1 flex justify-between text-xs text-muted tabular-nums">
            <span><Clock track={track} show="now" /></span>
            <span><Clock track={track} show="total" /></span>
          </div>
        </div>

        <div data-rise className="flex items-center justify-between">
          <button
            onClick={onCycleOrder}
            title={orderLabel[order]}
            aria-label={orderLabel[order]}
            className={`rounded-full p-3 ${order === "down" ? "text-muted hover:text-ink" : "text-accent"}`}
          >
            {order === "up" ? <UpwardIcon className="h-5 w-5" /> : <ShuffleIcon className="h-5 w-5" />}
          </button>
          <button onClick={onPrev} aria-label="Previous track" className="rounded-full p-3 text-ink">
            <PrevIcon className="h-7 w-7" />
          </button>
          <button
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-on-brand"
          >
            {isPlaying ? <PauseIcon className="h-7 w-7" /> : <PlayIcon className="h-7 w-7" />}
          </button>
          <button onClick={onNext} aria-label="Next track" className="rounded-full p-3 text-ink">
            <NextIcon className="h-7 w-7" />
          </button>
          <button
            onClick={onCycleRepeat}
            aria-label={repeatLabel[repeat]}
            className={`rounded-full p-3 ${repeat === "off" ? "text-muted" : "text-accent"}`}
          >
            {repeat === "one" ? <RepeatOneIcon className="h-5 w-5" /> : <RepeatIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>
      </div>
    </div>,
    document.body
  );
}
