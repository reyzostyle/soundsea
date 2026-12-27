"use client";

import { useState } from "react";
import { ArrowUpIcon } from "./Icons";

// One field. It empties the moment you send a link, so the next one can go right in;
// what happens to the link is shown on its own row in the list below.
export default function DownloadForm({ onDownload }: { onDownload: (link: string) => void }) {
  const [url, setUrl] = useState("");

  const send = (text: string) => {
    if (!text.trim()) return;
    onDownload(text.trim());
    setUrl("");
  };

  const paste = async () => {
    try {
      send(await navigator.clipboard.readText());
    } catch {
      // no permission: the field is still there to paste into
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(url);
      }}
      className="flex h-12 items-center gap-1 rounded-full bg-ink/8 pr-1 transition-colors focus-within:bg-ink/12"
    >
      <input
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onPaste={(e) => {
          // a pasted link needs no second step
          const text = e.clipboardData.getData("text");
          if (!url && /\w\.\w+\/\S/.test(text)) {
            e.preventDefault();
            send(text);
          }
        }}
        placeholder="Paste a link"
        aria-label="YouTube, TikTok, SoundCloud or Spotify link"
        className="h-full min-w-0 flex-1 rounded-l-full bg-transparent pl-5 text-sm text-ink outline-none placeholder:text-muted"
      />
      {url.trim() ? (
        <button type="submit" aria-label="Add" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
          <ArrowUpIcon className="h-5 w-5" />
        </button>
      ) : (
        <button type="button" onClick={paste} className="h-10 shrink-0 rounded-full bg-brand px-4 text-sm font-semibold text-on-brand">
          Paste
        </button>
      )}
    </form>
  );
}
