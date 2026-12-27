"use client";

import { CSSProperties } from "react";
import { Track } from "@/lib/types";
import { formatTime } from "@/lib/format";
import { usePlayhead } from "@/lib/playhead";

export function SeekBar({ track, onSeek, className }: { track: Track; onSeek: (seconds: number) => void; className: string }) {
  const { position, duration } = usePlayhead();
  const total = duration || track.duration || 0;
  return (
    <input
      type="range"
      min={0}
      max={total || 1}
      step={0.1}
      value={Math.min(position, total || 0)}
      onChange={(e) => onSeek(Number(e.target.value))}
      className={className}
      style={{ "--range": "var(--c-accent)", "--fill": `${total ? Math.min(100, (position / total) * 100) : 0}%` } as CSSProperties}
      aria-label="Seek"
    />
  );
}

export function Clock({ track, show }: { track: Track; show: "now" | "total" | "both" }) {
  const { position, duration } = usePlayhead();
  const total = formatTime(duration || track.duration || null);
  return <>{show === "now" ? formatTime(position) : show === "total" ? total : `${formatTime(position)} / ${total}`}</>;
}
