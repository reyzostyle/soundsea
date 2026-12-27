"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Track } from "@/lib/types";
import { audioUrl } from "@/lib/api";
import { formatTime } from "@/lib/format";
import TrackCover from "./TrackCover";
import { ChevronUpIcon, PauseIcon, PlayIcon, SearchIcon } from "./Icons";
import { EmptyState, PageHeader } from "./ui";
import { ui } from "@/lib/ui";

// The Studio tab: pick a track, and the editor (StudioEditor) opens over the page.
export default function StudioPicker({
  tracks,
  onSelect,
  onPreviewStart,
  mainPlaying,
}: {
  tracks: Track[];
  onSelect: (id: string) => void;
  onPreviewStart: () => void;
  mainPlaying: boolean;
}) {
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const a = new Audio();
    a.onplay = () => setPreviewPlaying(true);
    a.onpause = () => setPreviewPlaying(false);
    a.onended = () => setPreviewPlaying(false);
    audioRef.current = a;
    return () => {
      a.pause();
      a.src = "";
    };
  }, []);

  useEffect(() => {
    if (mainPlaying) audioRef.current?.pause();
  }, [mainPlaying]);

  const togglePreview = (t: Track) => {
    const a = audioRef.current;
    if (!a) return;
    if (previewId === t.id && !a.paused) {
      a.pause();
      return;
    }
    if (previewId !== t.id) {
      a.src = audioUrl(t.filename);
      setPreviewId(t.id);
    }
    onPreviewStart();
    a.play().catch(() => {});
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? tracks.filter((t) => t.title.toLowerCase().includes(q)) : tracks;
  }, [tracks, query]);

  if (!tracks.length) {
    return (
      <div className={ui.page}>
        <PageHeader title="Studio" />
        <EmptyState>Add a track to your library first.</EmptyState>
      </div>
    );
  }

  return (
    <div className={ui.page}>
      <PageHeader title="Studio" />
      <div className={`mb-3 ${ui.field}`}>
        <SearchIcon className="h-4 w-4 shrink-0 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your library"
          className={ui.fieldInput}
        />
      </div>
      <ul className="-mx-3">
        {shown.map((t) => (
          // the row is the button: anywhere on it opens the editor, and the cover
          // (a real button on top of it) plays the track instead
          <li key={t.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onSelect(t.id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(t.id))}
              className={`cursor-pointer ${ui.row}`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  togglePreview(t);
                }}
                className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md"
                aria-label={previewId === t.id && previewPlaying ? "Pause preview" : "Play preview"}
              >
                <TrackCover track={t} className="h-full w-full" />
                <span
                  className={`absolute inset-0 flex items-center justify-center bg-black/50 text-white transition-opacity ${
                    previewId === t.id ? "" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {previewId === t.id && previewPlaying ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}
                </span>
              </button>
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{t.title}</span>
              <span className="shrink-0 text-xs text-muted tabular-nums">{formatTime(t.duration)}</span>
              <ChevronUpIcon className="h-4 w-4 shrink-0 rotate-90 text-muted/60" />
            </div>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-6 text-sm text-muted">Nothing matches “{query}”.</li>}
      </ul>
    </div>
  );
}
