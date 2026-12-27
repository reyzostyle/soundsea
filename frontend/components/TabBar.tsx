"use client";

import { FadersIcon, RecordIcon, WaveIcon } from "./Icons";

const TABS = [
  { id: "library", label: "Library", icon: RecordIcon },
  { id: "studio", label: "Studio", icon: WaveIcon },
  { id: "settings", label: "Settings", icon: FadersIcon },
];

/** phones: the three places, under the thumb */
export default function TabBar({ view, onSelect }: { view: string; onSelect: (view: string) => void }) {
  const at = Math.max(0, TABS.findIndex((t) => t.id === view)); // playlists live in Library
  return (
    <nav className="relative grid grid-cols-3 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
      {/* one light that slides to where you are */}
      <span
        aria-hidden
        className="absolute top-1 left-0 flex w-1/3 justify-center transition-transform duration-500 ease-[var(--spring)]"
        style={{ transform: `translateX(${at * 100}%)` }}
      >
        <span className="h-8 w-16 rounded-full bg-accent-soft" />
      </span>
      {TABS.map(({ id, label, icon: Icon }, i) => (
        <button
          key={id}
          onClick={() => onSelect(id)}
          aria-current={at === i ? "page" : undefined}
          className={`relative flex flex-col items-center gap-1 pb-1.5 text-[11px] font-medium ${at === i ? "text-accent" : "text-muted"}`}
        >
          <span className="flex h-8 items-center">
            <Icon className="h-[22px] w-[22px]" />
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}
