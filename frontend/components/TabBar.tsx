"use client";

import { GlobeIcon, MusicIcon, ScissorsIcon, SettingsIcon } from "./Icons";

const TABS = [
  { id: "library", label: "Library", icon: MusicIcon },
  { id: "discover", label: "Discover", icon: GlobeIcon },
  { id: "studio", label: "Studio", icon: ScissorsIcon },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

/** phones: the four places, under the thumb */
export default function TabBar({ view, onSelect }: { view: string; onSelect: (view: string) => void }) {
  const active = TABS.some((t) => t.id === view) ? view : "library"; // playlists live in Library
  return (
    <nav className="grid shrink-0 grid-cols-4 bg-app pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
      {TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onSelect(id)}
          aria-current={active === id ? "page" : undefined}
          className={`flex flex-col items-center gap-1 py-1.5 text-[11px] font-medium ${active === id ? "text-ink" : "text-muted"}`}
        >
          <Icon className="h-6 w-6" />
          {label}
        </button>
      ))}
    </nav>
  );
}
