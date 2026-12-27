"use client";

import { useState } from "react";
import { Playlist, Track } from "@/lib/types";
import TrackCover from "./TrackCover";
import { CheckIcon, MusicIcon, PlusIcon } from "./Icons";

/** phones: playlists as a row of covers above the library */
export default function PlaylistStrip({
  playlists,
  trackById,
  onOpen,
  onCreate,
}: {
  playlists: Playlist[];
  trackById: Map<string, Track>;
  onOpen: (id: string) => void;
  onCreate: (name: string) => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  if (naming) {
    return (
      <form
        className="anim-view mb-4 flex h-12 items-center gap-1 rounded-full bg-ink/8 pr-1 md:hidden"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onCreate(name);
          setNaming(false);
          setName("");
        }}
      >
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => !name.trim() && setNaming(false)}
          placeholder="Playlist name"
          className="h-full min-w-0 flex-1 bg-transparent pl-5 outline-none placeholder:text-muted"
        />
        <button type="submit" aria-label="Create" className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-on-brand">
          <CheckIcon className="h-5 w-5" />
        </button>
      </form>
    );
  }

  return (
    <div className="no-scrollbar -mx-4 mb-3 flex gap-3 overflow-x-auto px-4 md:hidden">
      {playlists.map((p) => {
        const first = p.trackIds.map((id) => trackById.get(id)).find((t) => t?.thumbnail) ?? null;
        return (
          <button key={p.id} onClick={() => onOpen(p.id)} className="w-24 shrink-0 text-left">
            {p.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.thumbnail} alt="" className="h-24 w-24 rounded-xl object-cover" />
            ) : first ? (
              <TrackCover track={first} className="h-24 w-24 rounded-xl" />
            ) : (
              <span className="flex h-24 w-24 items-center justify-center rounded-xl bg-elevated">
                <MusicIcon className="h-6 w-6 text-muted" />
              </span>
            )}
            <span className="mt-1.5 block truncate text-xs font-medium text-ink">{p.name}</span>
          </button>
        );
      })}
      <button onClick={() => setNaming(true)} className="w-24 shrink-0 text-left">
        <span className="flex h-24 w-24 items-center justify-center rounded-xl bg-ink/6">
          <PlusIcon className="h-6 w-6 text-muted" />
        </span>
        <span className="mt-1.5 block truncate text-xs font-medium text-muted">New playlist</span>
      </button>
    </div>
  );
}
