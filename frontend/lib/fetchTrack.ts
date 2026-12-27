import { API_BASE } from "./api";
import { Track } from "./types";

/** Turn a link into a track. Throws an Error whose message can be shown as is. */
export async function fetchTrack(url: string): Promise<Track> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/download`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new Error("No connection. Try again when you're back online.");
  }
  const data = (await res.json().catch(() => null)) as {
    title?: string;
    filename?: string;
    duration?: number | null;
    thumbnail?: string | null;
    error?: string;
  } | null;
  if (!res.ok || !data?.filename) throw new Error(data?.error || "Couldn't add that. Try again in a minute.");
  return {
    id: crypto.randomUUID(),
    title: data.title || "Unknown title",
    filename: data.filename,
    duration: data.duration ?? null,
    thumbnail: data.thumbnail ?? null,
    addedAt: Date.now(),
    sourceUrl: /https?:\/\/\S+/.exec(url)?.[0] ?? url,
  };
}
