"use client";

import { useEffect, useRef } from "react";
import { formatTenths } from "@/lib/format";

// The cut: a waveform in a frame you drag by its two thick ends, like trimming a video
// on a phone. An end moves only while it is held.

const GUTTER = 26; // room for the handles, which hang outside the kept part
const HANDLE = 18;
const TOP = 30; // space above the frame for the time bubble
const MIN_LEN = 0.5;

type Drag = { kind: "start" | "end" | "scrub"; id: number; dx: number; x: number; from: number; moved: boolean };

export default function Trimmer({
  peaks,
  duration,
  start,
  end,
  fadeIn = 0,
  fadeOut = 0,
  playing,
  getPlayhead,
  onTrim,
  onTrimEnd,
  onSeek,
  className = "h-36",
}: {
  /** loudness 0–1, evenly spread over the track; more than the screen has pixels is fine */
  peaks: ArrayLike<number>;
  duration: number;
  start: number;
  end: number;
  /** seconds of the original */
  fadeIn?: number;
  fadeOut?: number;
  playing: boolean;
  getPlayhead: () => number;
  onTrim: (start: number, end: number) => void;
  /** the finger let go of an end */
  onTrimEnd?: (which: "start" | "end") => void;
  onSeek: (t: number) => void;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const wake = useRef<() => void>(() => {});
  // the drawing loop reads the latest props from here
  const p = useRef({ peaks, duration, start, end, fadeIn, fadeOut, playing, getPlayhead, onTrim, onTrimEnd, onSeek });
  p.current = { peaks, duration, start, end, fadeIn, fadeOut, playing, getPlayhead, onTrim, onTrimEnd, onSeek };

  useEffect(() => wake.current(), [peaks, duration, start, end, fadeIn, fadeOut, playing]);

  useEffect(() => {
    const box = boxRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let frame = 0;
    let W = 0;
    let H = 0;

    const xOf = (t: number) => GUTTER + (t / p.current.duration) * (W - 2 * GUTTER);
    const tOf = (x: number) => ((x - GUTTER) / (W - 2 * GUTTER)) * p.current.duration;

    const resize = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      W = box.clientWidth;
      H = box.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wake.current();
    };

    const applyDrag = () => {
      const d = drag.current;
      if (!d) return;
      const s = p.current;
      const t = tOf(d.x - d.dx);
      if (d.kind === "scrub") s.onSeek(Math.min(Math.max(t, s.start), s.end));
      else if (d.kind === "start") {
        const v = Math.min(Math.max(0, t), s.end - MIN_LEN);
        if (Math.abs(v - s.start) > 0.001) s.onTrim(v, s.end);
      } else {
        const v = Math.max(Math.min(s.duration, t), s.start + MIN_LEN);
        if (Math.abs(v - s.end) > 0.001) s.onTrim(s.start, v);
      }
    };

    const draw = () => {
      frame = 0;
      const s = p.current;
      const d = drag.current;

      const css = getComputedStyle(box);
      const ink = css.getPropertyValue("--c-ink").trim() || "#fff";
      const accent = css.getPropertyValue("--c-accent").trim() || ink;
      const app = css.getPropertyValue("--c-app").trim() || "#000";
      const y0 = TOP;
      const h = H - TOP;
      const xs = xOf(s.start);
      const xe = xOf(s.end);
      ctx.clearRect(0, 0, W, H);

      // bars
      const n = s.peaks.length;
      const BAR = 3;
      const STEP = 5;
      const perBar = (STEP / (W - 2 * GUTTER)) * s.duration;
      const head = s.getPlayhead();
      for (let i = 0; ; i++) {
        const t0 = i * perBar;
        const x = xOf(t0);
        if (!n || t0 >= s.duration || x > W) break;
        const from = Math.max(0, Math.floor((t0 / s.duration) * n));
        const to = Math.min(n, Math.max(from + 1, Math.ceil(((t0 + perBar) / s.duration) * n)));
        let peak = 0;
        for (let j = from; j < to; j++) if (s.peaks[j] > peak) peak = s.peaks[j];
        const mid = t0 + perBar / 2;
        const inside = mid >= s.start && mid <= s.end;
        let env = 1;
        if (inside && s.fadeIn > 0) env = Math.min(env, (mid - s.start) / s.fadeIn);
        if (inside && s.fadeOut > 0) env = Math.min(env, (s.end - mid) / s.fadeOut);
        const bh = Math.max(3, peak * env * (h - 30));
        ctx.globalAlpha = inside ? (mid <= head ? 1 : 0.5) : 0.16;
        ctx.fillStyle = inside && mid <= head ? accent : ink;
        ctx.beginPath();
        ctx.roundRect(x, y0 + (h - bh) / 2, BAR, bh, 1.5);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // the frame: two solid ends joined by a thin rail
      ctx.fillStyle = accent;
      ctx.fillRect(xs, y0, xe - xs, 2.5);
      ctx.fillRect(xs, y0 + h - 2.5, xe - xs, 2.5);
      const end_ = (x: number, left: boolean, held: boolean) => {
        const w = HANDLE + (held ? 3 : 0);
        ctx.beginPath();
        ctx.roundRect(left ? x - w : x, y0, w, h, left ? [9, 0, 0, 9] : [0, 9, 9, 0]);
        ctx.fillStyle = accent;
        ctx.fill();
        // a chevron that says which way it goes
        const cx = left ? x - w / 2 : x + w / 2;
        const cy = y0 + h / 2;
        const k = left ? 1 : -1;
        ctx.strokeStyle = app;
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx + 2.5 * k, cy - 7);
        ctx.lineTo(cx - 2.5 * k, cy);
        ctx.lineTo(cx + 2.5 * k, cy + 7);
        ctx.stroke();
      };
      end_(xs, true, d?.kind === "start");
      end_(xe, false, d?.kind === "end");

      // playhead
      if (head >= s.start && head <= s.end && (!d || d.kind === "scrub")) {
        const x = Math.min(Math.max(xOf(head), xs + 1), xe - 1);
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.roundRect(x - 1.25, y0 - 6, 2.5, h + 6, 1.25);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y0 - 6, 4.5, 0, 7);
        ctx.fill();
      }

      // the time being chosen, above the finger
      if (d && d.kind !== "scrub") {
        const t = d.kind === "start" ? s.start : s.end;
        const label = formatTenths(t);
        ctx.font = `600 13px ${css.fontFamily}`;
        const tw = ctx.measureText(label).width + 18;
        const cx = Math.min(Math.max(d.kind === "start" ? xs : xe, tw / 2), W - tw / 2);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, 0, tw, 23, 11.5);
        ctx.fill();
        ctx.fillStyle = app;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, cx, 12);
      }

      if (s.playing) frame = requestAnimationFrame(draw);
    };
    wake.current = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    const down = (e: PointerEvent) => {
      if (drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
      const r = box.getBoundingClientRect();
      const x = e.clientX - r.left;
      const s = p.current;
      const cs = xOf(s.start) - HANDLE / 2;
      const ce = xOf(s.end) + HANDLE / 2;
      const ds = Math.abs(x - cs);
      const de = Math.abs(x - ce);
      // generous outwards, tighter inwards, so scrubbing near an end still works
      const grabS = x < cs ? 60 : 24;
      const grabE = x > ce ? 60 : 24;
      const kind = ds <= grabS && ds <= de ? "start" : de <= grabE ? "end" : "scrub";
      const at = kind === "start" ? xOf(s.start) : kind === "end" ? xOf(s.end) : x;
      drag.current = { kind, id: e.pointerId, dx: x - at, x, from: x, moved: false };
      try {
        box.setPointerCapture(e.pointerId);
      } catch {}
      if (kind === "scrub") applyDrag();
      wake.current();
    };
    const move = (e: PointerEvent) => {
      // the button was let go somewhere we never heard about it: the end must not follow
      if (drag.current && e.pointerType === "mouse" && !(e.buttons & 1)) finish();
      const d = drag.current;
      const x = e.clientX - box.getBoundingClientRect().left;
      if (!d) {
        const s = p.current;
        const near = Math.min(Math.abs(x - xOf(s.start) + HANDLE / 2), Math.abs(x - xOf(s.end) - HANDLE / 2)) < 24;
        box.style.cursor = near ? "ew-resize" : "text";
        return;
      }
      if (e.pointerId !== d.id) return;
      d.x = x;
      if (Math.abs(x - d.from) > 3) d.moved = true;
      if (d.moved || d.kind === "scrub") applyDrag();
      wake.current();
    };
    const finish = () => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      if (box.hasPointerCapture(d.id)) box.releasePointerCapture(d.id);
      if (d.kind !== "scrub" && d.moved) p.current.onTrimEnd?.(d.kind);
      wake.current();
    };
    const up = (e: PointerEvent) => e.pointerId === drag.current?.id && finish();
    const noDrag = (e: Event) => e.preventDefault(); // the browser's own drag would swallow the release
    // Safari's swipe-back starts at the screen edge, right where the left end sits; only a
    // cancelled touchstart keeps it from taking the page away mid-cut
    const touch = (e: TouchEvent) => {
      const x = e.touches[0]?.clientX ?? 100;
      if ((drag.current && drag.current.kind !== "scrub") || x < 28 || x > window.innerWidth - 28) e.preventDefault();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", finish);
    box.addEventListener("lostpointercapture", up);
    box.addEventListener("dragstart", noDrag);
    box.addEventListener("touchstart", touch, { passive: false });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", finish);
      box.removeEventListener("lostpointercapture", up);
      box.removeEventListener("dragstart", noDrag);
      box.removeEventListener("touchstart", touch);
    };
  }, []);

  const key = (which: "start" | "end") => (e: React.KeyboardEvent) => {
    const by = (e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0) * (e.shiftKey ? 10 : 1);
    if (!by) return;
    e.preventDefault();
    if (which === "start") onTrim(Math.min(Math.max(0, start + by), end - MIN_LEN), end);
    else onTrim(start, Math.max(Math.min(duration, end + by), start + MIN_LEN));
  };

  return (
    <div ref={boxRef} className={`relative w-full touch-pan-y select-none [-webkit-touch-callout:none] ${className}`}>
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      {(["start", "end"] as const).map((w) => (
        <span
          key={w}
          role="slider"
          tabIndex={0}
          aria-label={w === "start" ? "Start of the cut" : "End of the cut"}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(w === "start" ? start : end)}
          aria-valuetext={formatTenths(w === "start" ? start : end)}
          onKeyDown={key(w)}
          className={`pointer-events-none absolute top-[30px] bottom-0 w-6 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ink ${w === "start" ? "left-0.5" : "right-0.5"}`}
        />
      ))}
    </div>
  );
}
