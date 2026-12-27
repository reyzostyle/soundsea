import { Track } from "./types";

// Tracks added before signing in. They are pushed into the account on sign-in even when
// it already holds a library; everything else on the device is just a copy of the account.
const KEY = "mp.guest";

export function guestIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function markGuest(track: Track) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...guestIds(), track.id]));
  } catch {}
}

export function clearGuest() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
