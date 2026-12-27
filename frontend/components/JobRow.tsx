"use client";

import { MusicIcon, XIcon } from "./Icons";

/** a track on its way: a link being fetched or an edit being rendered */
export type Job = {
  id: string;
  title: string;
  thumbnail: string | null;
  error: string | null;
  run: () => void;
};

export default function JobRow({ job, onDismiss }: { job: Job; onDismiss: () => void }) {
  return (
    <li className="anim-view flex items-center gap-3 rounded-xl px-3 py-2">
      <div className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-elevated ${job.error ? "" : "shimmer"}`}>
        {job.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={job.thumbnail} alt="" className="h-full w-full object-cover opacity-60" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <MusicIcon className="h-5 w-5 text-muted" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1" role="status">
        <p className="truncate text-sm font-medium text-muted">{job.title}</p>
        {job.error && <p className="mt-0.5 text-xs leading-snug text-pretty text-red-400">{job.error}</p>}
      </div>
      {job.error && (
        <>
          <button onClick={job.run} className="h-9 shrink-0 rounded-full bg-ink/8 px-3.5 text-sm font-medium text-ink hover:bg-ink/14">
            Retry
          </button>
          <button onClick={onDismiss} aria-label="Dismiss" className="shrink-0 rounded-full p-2 text-muted hover:text-ink">
            <XIcon className="h-4 w-4" />
          </button>
        </>
      )}
    </li>
  );
}
