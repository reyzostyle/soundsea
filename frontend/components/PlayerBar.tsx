"use client";

import { CSSProperties } from "react";
import { PlayOrder, RepeatMode, Track } from "@/lib/types";
import TrackCover from "./TrackCover";
import { Clock, SeekBar } from "./SeekBar";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon, UpwardIcon, VolumeIcon } from "./Icons";

type Props = {
  track: Track;
  isPlaying: boolean;
  repeat: RepeatMode;
  order: PlayOrder;
  volume: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onCycleRepeat: () => void;
  onCycleOrder: () => void;
  onVolume: (v: number) => void;
  /** phone only: tapping the song opens the full-screen player */
  onExpand: () => void;
};

export const orderLabel: Record<PlayOrder, string> = {
  down: "Order: top to bottom",
  shuffle: "Order: shuffle",
  up: "Order: bottom to top",
};

export const repeatLabel: Record<RepeatMode, string> = {
  off: "Repeat: off",
  all: "Repeat: playlist",
  one: "Repeat: one track",
};

export default function PlayerBar({
  track,
  isPlaying,
  repeat,
  order,
  volume,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onCycleRepeat,
  onCycleOrder,
  onVolume,
  onExpand,
}: Props) {
  const side = "flex h-12 w-12 items-center justify-center rounded-full md:h-10 md:w-10";

  return (
    <div className="relative">
      {/* everything works from here; the full-screen player is only for looking */}
      <div className="relative grid gap-x-4 px-3 pt-3 pb-1 [grid-template-areas:'track'_'seek'_'keys'] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:px-4 md:pb-2 md:[grid-template-areas:'track_keys_volume'_'seek_seek_seek']">
        <button
          onClick={onExpand}
          aria-label="Open full-screen player"
          className="flex min-w-0 items-center gap-3 text-left [grid-area:track] md:pointer-events-none"
        >
          <span data-bar-cover className="h-10 w-10 shrink-0 md:h-11 md:w-11">
            <TrackCover track={track} className="h-full w-full rounded-[10px]" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{track.title}</span>
          <span className="shrink-0 text-xs text-muted tabular-nums md:hidden">
            <Clock track={track} show="both" />
          </span>
        </button>

        <div className="flex items-center gap-2 pt-2 text-[11px] text-muted tabular-nums [grid-area:seek] md:pt-1">
          <span className="hidden w-9 text-right md:block"><Clock track={track} show="now" /></span>
          <SeekBar track={track} onSeek={onSeek} className="h-6 min-w-0 flex-1 md:h-4" />
          <span className="hidden w-9 md:block"><Clock track={track} show="total" /></span>
        </div>

        <div className="flex items-center justify-between [grid-area:keys] md:justify-center md:gap-2">
          <button
            onClick={onCycleOrder}
            title={orderLabel[order]}
            aria-label={orderLabel[order]}
            className={`${side} ${order === "down" ? "text-muted hover:text-ink" : "text-accent"}`}
          >
            {order === "up" ? <UpwardIcon className="h-5 w-5" /> : <ShuffleIcon className="h-5 w-5" />}
          </button>
          <button onClick={onPrev} className={`${side} text-ink`} aria-label="Previous track">
            <PrevIcon className="h-6 w-6" />
          </button>
          <button
            onClick={onTogglePlay}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-on-brand md:h-11 md:w-11"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
          </button>
          <button onClick={onNext} className={`${side} text-ink`} aria-label="Next track">
            <NextIcon className="h-6 w-6" />
          </button>
          <button
            onClick={onCycleRepeat}
            title={repeatLabel[repeat]}
            aria-label={repeatLabel[repeat]}
            className={`${side} ${repeat === "off" ? "text-muted hover:text-ink" : "text-accent"}`}
          >
            {repeat === "one" ? <RepeatOneIcon className="h-5 w-5" /> : <RepeatIcon className="h-5 w-5" />}
          </button>
        </div>

        {/* volume: desktop only (iOS ignores programmatic volume) */}
        <div className="hidden items-center justify-end gap-1.5 [grid-area:volume] md:flex">
          <button
            onClick={() => onVolume(volume === 0 ? 1 : 0)}
            className={`p-1 ${volume === 0 ? "text-muted/50" : "text-muted hover:text-ink"}`}
            title={volume === 0 ? "Unmute" : "Mute"}
            aria-label={volume === 0 ? "Unmute" : "Mute"}
          >
            <VolumeIcon className="h-5 w-5" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolume(Number(e.target.value))}
            className="h-4 w-24"
            style={{ "--fill": `${volume * 100}%` } as CSSProperties}
            aria-label="Volume"
          />
        </div>
      </div>
    </div>
  );
}
