"use client";

import { CSSProperties } from "react";
import { RepeatMode, Track } from "@/lib/types";
import { formatTime } from "@/lib/format";
import TrackCover from "./TrackCover";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon, VolumeIcon } from "./Icons";

type Props = {
  track: Track;
  isPlaying: boolean;
  position: number;
  duration: number;
  repeat: RepeatMode;
  shuffle: boolean;
  volume: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onVolume: (v: number) => void;
  /** phone only: tapping the bar opens the full-screen player */
  onExpand: () => void;
};

const repeatLabel: Record<RepeatMode, string> = {
  off: "Repeat: off",
  all: "Repeat: playlist",
  one: "Repeat: one track",
};

export default function PlayerBar({
  track,
  isPlaying,
  position,
  duration,
  repeat,
  shuffle,
  volume,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onCycleRepeat,
  onToggleShuffle,
  onVolume,
  onExpand,
}: Props) {
  const total = duration || track.duration || 0;
  const pct = total ? Math.min(100, (position / total) * 100) : 0;

  return (
    <div className="relative shrink-0 bg-app px-2 md:border-t md:border-line md:px-0">
      <div className="relative mx-auto flex max-w-6xl flex-col gap-1.5 overflow-hidden rounded-2xl bg-elevated px-2 py-2 md:rounded-none md:bg-transparent md:px-8 md:py-3">
        {/* phones: how far along, as a line on the edge; scrubbing is in the full player */}
        <span className="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-ink/10 md:hidden">
          <span className="block h-full bg-ink" style={{ width: `${pct}%` }} />
        </span>
        <div className="flex items-center gap-3">
          {/* on a phone the track itself is a button: it opens the full-screen player */}
          <button
            onClick={onExpand}
            aria-label={"Open full-screen player"}
            className="flex min-w-0 flex-1 items-center gap-3 text-left md:pointer-events-none"
          >
            <TrackCover track={track} className="h-11 w-11 shrink-0 rounded-lg" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{track.title}</span>
            </span>
          </button>
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              onClick={onToggleShuffle}
              title={shuffle ? "Shuffle: on" : "Shuffle: off"}
              aria-label={shuffle ? "Shuffle: on" : "Shuffle: off"}
              className={`hidden rounded-md p-2 sm:block ${shuffle ? "text-accent" : "text-muted hover:text-ink"}`}
            >
              <ShuffleIcon className="h-5 w-5" />
            </button>
            <button
              onClick={onPrev}
                className="hidden rounded-md p-2 text-muted enabled:hover:text-ink sm:block"
              aria-label="Previous track"
            >
              <PrevIcon />
            </button>
            <button
              onClick={onTogglePlay}
                className="rounded-full bg-ink p-2.5 text-app transition duration-150 enabled:hover:opacity-90 enabled:active:scale-95 disabled:opacity-40"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button
              onClick={onNext}
                className="rounded-md p-2 text-muted enabled:hover:text-ink disabled:opacity-40"
              aria-label="Next track"
            >
              <NextIcon />
            </button>
            <button
              onClick={onCycleRepeat}
              title={repeatLabel[repeat]}
              aria-label={repeatLabel[repeat]}
              className={`relative hidden rounded-md p-2 sm:block ${
                repeat === "off" ? "text-muted hover:text-ink" : "text-accent"
              }`}
            >
              {repeat === "one" ? <RepeatOneIcon className="h-5 w-5" /> : <RepeatIcon className="h-5 w-5" />}
            </button>
            {/* volume: desktop only (iOS ignores programmatic volume) */}
            <div className="hidden items-center gap-1.5 pl-2 md:flex">
              <button
                onClick={() => onVolume(volume === 0 ? 1 : 0)}
                className={`p-1 ${volume === 0 ? "text-muted/50" : "text-muted hover:text-ink"}`}
                title={volume === 0 ? "Unmute" : "Mute"}
                aria-label={volume === 0 ? "Unmute" : "Mute"}
              >
                <VolumeIcon className="h-4 w-4" />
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
        <div className="hidden items-center gap-2 text-[11px] md:flex text-muted tabular-nums">
          <span className="w-10 text-right">{formatTime(position)}</span>
          <input
            type="range"
            min={0}
            max={total || 1}
            step={0.1}
            value={Math.min(position, total || 0)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="h-4 min-w-0 flex-1 disabled:opacity-40"
            style={{ "--fill": `${pct}%` } as CSSProperties}
            aria-label="Seek"
          />
          <span className="w-10">{formatTime(total || null)}</span>
        </div>
      </div>
    </div>
  );
}
