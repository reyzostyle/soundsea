"use client";

import { ComponentType, useCallback, useEffect, useLayoutEffect, useState } from "react";
import Front from "./Front";
import { Track } from "@/lib/types";
import { loadTracks, saveTracks } from "@/lib/storage";
import { markGuest } from "@/lib/guest";

const load = () => import("./App").then((m) => m.default);

// Someone who already has a library gets the app; its code starts loading before React does.
const startsInApp = () => typeof document !== "undefined" && document.documentElement.dataset.start === "app";
if (startsInApp()) void load();

const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function Root() {
  const [mode, setMode] = useState<"front" | "app">("front");
  const [signIn, setSignIn] = useState(false);
  const [App, setApp] = useState<ComponentType<{ signIn?: boolean }> | null>(null);

  const enter = useCallback(() => {
    document.documentElement.dataset.start = "app";
    window.scrollTo(0, 0);
    if (/[?&]front/.test(window.location.search)) window.history.replaceState(null, "", "/");
    setMode("app");
    void load().then((c) => setApp(() => c));
  }, []);

  useLayout(() => {
    if (startsInApp()) enter();
  }, [enter]);

  // on the front page, fetch the app in the background so the button feels instant
  useEffect(() => {
    if (startsInApp()) return;
    const t = setTimeout(() => void load(), 2500);
    return () => clearTimeout(t);
  }, []);

  const open: React.ComponentProps<typeof Front>["onOpen"] = (opts) => {
    try {
      localStorage.setItem("mp.open", "1");
      if (opts?.keep) {
        const { track, position, playing } = opts.keep;
        saveTracks([track, ...loadTracks()] as Track[]);
        markGuest(track);
        localStorage.setItem("mp.playback", JSON.stringify({ trackId: track.id, source: "library", position }));
        if (playing) sessionStorage.setItem("mp.keepPlaying", "1");
      }
    } catch {}
    setSignIn(!!opts?.signIn);
    enter();
  };

  return (
    <>
      {mode === "front" && (
        <div id="front">
          <Front onOpen={open} />
        </div>
      )}
      {App ? <App signIn={signIn} /> : <Boot />}
    </>
  );
}

/** the app's outline while its code arrives */
function Boot() {
  return (
    <div id="boot" aria-hidden className="mx-auto flex h-dvh w-full max-w-6xl">
      <div className="hidden w-60 md:block" />
      <div className="flex-1 px-4 pt-5 md:px-8 md:pt-10">
        <div className="mx-auto max-w-3xl">
          <div className="h-9 w-32 rounded-lg bg-ink/6" />
          <div className="mt-5 h-12 rounded-full bg-ink/6" />
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="mt-4 flex items-center gap-3" style={{ opacity: 1 - i * 0.13 }}>
              <div className="h-12 w-12 rounded-lg bg-ink/6" />
              <div className="h-3.5 rounded bg-ink/6" style={{ width: `${62 - ((i * 17) % 30)}%` }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
