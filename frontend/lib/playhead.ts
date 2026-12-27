import { useSyncExternalStore } from "react";

// Where the song is. It changes four times a second, so it lives outside React state:
// only the seek bars listen, and the rest of the app stays still while music plays.

type Playhead = { position: number; duration: number };
let now: Playhead = { position: 0, duration: 0 };
const START = now;
const subs = new Set<() => void>();

export function setPlayhead(change: Partial<Playhead>) {
  now = { ...now, ...change };
  subs.forEach((f) => f());
}
export const getPlayhead = () => now;

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const usePlayhead = () => useSyncExternalStore(subscribe, getPlayhead, () => START);
