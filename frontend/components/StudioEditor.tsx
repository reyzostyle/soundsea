"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Track } from "@/lib/types";
import { audioUrl } from "@/lib/api";
import { formatTenths } from "@/lib/format";
import { SPEEDS, StudioPreview, StudioSettings, computePeaks, decodeTrack, editSuffix, speedName } from "@/lib/studio";
import TrackCover from "./TrackCover";
import ConfirmDialog from "./ConfirmDialog";
import Slider from "./Slider";
import Trimmer from "./Trimmer";
import { BassIcon, FadeIcon, PauseIcon, PlayIcon, ReverbIcon, SlidersIcon, XIcon } from "./Icons";
import { Segmented, Switch } from "./ui";
import { useExit } from "@/lib/useExit";
import { ui } from "@/lib/ui";

// what one tap on an effect gives; the sliders behind the faders button go further
const TAP = { reverb: 0.5, bass: 10, fade: 2.5 };

export type EditOrder = { track: Track; settings: StudioSettings; title: string; replace: boolean };

// The editor fills the screen, so nothing behind it can scroll or slide away. Save
// hands the order over and closes at once; the rendering goes on in the library.
export default function StudioEditor({
  track,
  onClose: gone,
  onSave,
  registerToggle,
  registerClose,
}: {
  track: Track;
  onClose: () => void;
  onSave: (order: EditOrder) => void;
  /** gives the page a way to start/stop the preview (the space bar) */
  registerToggle: (fn: (() => void) | null) => void;
  /** gives the page a way to ask for closing (the browser's back) */
  registerClose: (fn: (() => void) | null) => void;
}) {
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [length, setLength] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState<StudioSettings | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tuning, setTuning] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, onClose] = useExit(gone);
  const preview = useRef<StudioPreview | null>(null);
  const head = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    if ((track.duration ?? 0) > 25 * 60) {
      setError("This one is too long to edit. Studio takes tracks up to 25 minutes.");
      return;
    }
    decodeTrack(audioUrl(track.filename))
      .then((buf) => {
        if (cancelled) return;
        preview.current = new StudioPreview(buf);
        setPeaks(computePeaks(buf, Math.min(24000, Math.ceil(buf.duration * 60))));
        setLength(buf.duration);
        setS({ start: 0, end: buf.duration, speed: 1, bass: 0, reverb: 0, fadeIn: 0, fadeOut: 0 });
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Could not load the audio."));
    return () => {
      cancelled = true;
      preview.current?.dispose();
      preview.current = null;
    };
  }, [track.filename, track.duration]);

  const getHead = useCallback(() => (preview.current?.playing ? preview.current.position() : head.current), []);

  const play = (settings: StudioSettings, from: number) => {
    const p = preview.current;
    if (!p) return;
    p.play(settings, from, () => {
      head.current = settings.start;
      setPlaying(false);
    });
    setPlaying(true);
  };
  const stop = () => {
    const p = preview.current;
    if (!p) return;
    p.stop();
    head.current = p.position();
    setPlaying(false);
  };
  const toggle = () => {
    if (!s) return;
    if (preview.current?.playing) stop();
    else play(s, head.current >= s.end - 0.1 || head.current < s.start ? s.start : head.current);
  };

  // speed, bass and reverb are heard at once; fades restart from where it is
  const update = (patch: Partial<StudioSettings>, restart = false) => {
    if (!s) return;
    const next = { ...s, ...patch };
    setS(next);
    const p = preview.current;
    if (!p) return;
    if (restart && p.playing) play(next, p.position());
    else p.apply(next);
  };

  const trim = (start: number, end: number) => {
    if (!s) return;
    if (preview.current?.playing) stop();
    setS({ ...s, start, end });
    head.current = Math.min(Math.max(head.current, start), end);
  };
  // let go of an end and hear that end
  const trimmed = (which: "start" | "end") => {
    setS((cur) => {
      if (cur) {
        const from = which === "start" ? cur.start : Math.max(cur.start, cur.end - 2.5 * cur.speed);
        queueMicrotask(() => play(cur, from));
      }
      return cur;
    });
  };

  const dirty = !!s && (s.start > 0.01 || s.end < length - 0.01 || s.speed !== 1 || s.bass > 0 || s.reverb > 0 || s.fadeIn > 0 || s.fadeOut > 0);
  const autoName = s && dirty && !replace ? `${track.title} (${editSuffix(s)})` : track.title;

  const leave = () => {
    stop();
    if (dirty) setConfirmLeave(true);
    else onClose();
  };

  const fns = useRef({ toggle, leave });
  fns.current = { toggle, leave };
  useEffect(() => {
    registerToggle(() => fns.current.toggle());
    registerClose(() => fns.current.leave());
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && fns.current.leave();
    window.addEventListener("keydown", onKey);
    return () => {
      registerToggle(null);
      registerClose(null);
      window.removeEventListener("keydown", onKey);
    };
  }, [registerToggle, registerClose]);

  // no swipe-back from the edge while cutting, wherever the finger lands
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const edge = (e: TouchEvent) => {
      const x = e.touches[0]?.clientX ?? 100;
      const onControl = (e.target as HTMLElement).closest("button, input, a");
      if ((x < 28 || x > window.innerWidth - 28) && !onControl) e.preventDefault();
    };
    el.addEventListener("touchstart", edge, { passive: false });
    return () => el.removeEventListener("touchstart", edge);
  }, []);

  const save = () => {
    if (!s || !dirty) return;
    preview.current?.stop();
    onSave({ track, settings: s, title: (name ?? autoName).trim() || autoName, replace });
  };

  // a fade can't be longer than half of what is kept
  const fadeMax = s ? Math.min(10, (s.end - s.start) / s.speed / 2) : 0;
  const effects = s && [
    { label: "Reverb", icon: ReverbIcon, on: s.reverb > 0, tap: () => update({ reverb: s.reverb ? 0 : TAP.reverb }) },
    { label: "Bass", icon: BassIcon, on: s.bass > 0, tap: () => update({ bass: s.bass ? 0 : TAP.bass }) },
    {
      label: "Fade",
      icon: FadeIcon,
      on: s.fadeIn > 0 || s.fadeOut > 0,
      tap: () => {
        const v = s.fadeIn || s.fadeOut ? 0 : Math.min(TAP.fade, fadeMax);
        update({ fadeIn: v, fadeOut: v }, true);
      },
    },
  ];

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Studio"
      data-leaving={leaving}
      className="anim-sheet fixed inset-0 z-[70] flex touch-pan-y flex-col overflow-hidden overscroll-none bg-app"
    >
      {track.thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.thumbnail} alt="" aria-hidden className="cover-glow" />
      )}

      <header className="relative flex shrink-0 items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 md:px-8">
        <button onClick={leave} className={ui.btnIcon} aria-label="Close">
          <XIcon className="h-5 w-5" />
        </button>
        <button onClick={save} disabled={!dirty} className={ui.btnPrimary}>
          Save
        </button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-none">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center gap-7 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-col items-center gap-4 px-6">
            <TrackCover track={track} className="h-28 w-28 rounded-2xl shadow-2xl sm:h-40 sm:w-40" />
            <input
              value={name ?? autoName}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              aria-label="Name"
              spellCheck={false}
              className="w-full truncate rounded-lg bg-transparent px-2 py-1 text-center text-lg font-medium tracking-tight text-ink outline-none transition-colors hover:bg-ink/5 focus:bg-ink/10"
            />
          </div>

          {error ? (
            <p className="px-6 py-10 text-center text-sm text-muted">{error}</p>
          ) : (
            <>
              <div className="px-2 sm:px-4">
                {s && peaks ? (
                  <div className="anim-fade">
                    <Trimmer
                      peaks={peaks}
                      duration={length}
                      start={s.start}
                      end={s.end}
                      fadeIn={s.fadeIn * s.speed}
                      fadeOut={s.fadeOut * s.speed}
                      playing={playing}
                      getPlayhead={getHead}
                      onTrim={trim}
                      onTrimEnd={trimmed}
                      onSeek={(t) => {
                        head.current = t;
                        if (preview.current?.playing) play(s, t);
                        else setS({ ...s });
                      }}
                      className="h-40"
                    />
                  </div>
                ) : (
                  <div className="h-40 px-6 pt-[30px]">
                    <div className="h-full animate-pulse rounded-lg bg-ink/5" />
                  </div>
                )}
                <div className="mt-3 grid grid-cols-3 items-center px-3 text-base sm:text-sm text-muted tabular-nums">
                  <span>{s && <TimeField label="Start" value={s.start} onChange={(t) => trim(Math.min(Math.max(0, t), s.end - 0.5), s.end)} />}</span>
                  <span className="text-center font-medium text-ink">{s ? formatTenths((s.end - s.start) / s.speed) : ""}</span>
                  <span className="text-right">{s && <TimeField label="End" right value={s.end} onChange={(t) => trim(s.start, Math.max(Math.min(length, t), s.start + 0.5))} />}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 items-center px-6">
                <button
                  onClick={() => setTuning((v) => !v)}
                  disabled={!s}
                  aria-label="Fine-tune"
                  aria-expanded={tuning}
                  className={`flex h-11 w-11 items-center justify-center rounded-full ${tuning ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
                >
                  <SlidersIcon className="h-6 w-6" />
                </button>
                <button
                  onClick={toggle}
                  disabled={!s}
                  aria-label={playing ? "Pause" : "Play"}
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand text-on-brand transition disabled:opacity-40"
                >
                  {playing ? <PauseIcon className="h-7 w-7" /> : <PlayIcon className="h-7 w-7 translate-x-0.5" />}
                </button>
                {dirty && s && (
                  <button
                    onClick={() => {
                      stop();
                      head.current = 0;
                      setName(null);
                      const fresh = { start: 0, end: length, speed: 1, bass: 0, reverb: 0, fadeIn: 0, fadeOut: 0 };
                      preview.current?.apply(fresh);
                      setS(fresh);
                    }}
                    className="anim-fade justify-self-end rounded-full px-3 py-2 text-sm text-muted hover:text-ink"
                  >
                    Reset
                  </button>
                )}
              </div>

              {tuning && s ? (
                <div key="tune" className="anim-view mx-4 grid gap-x-8 gap-y-5 rounded-[26px] bg-ink/6 p-5 sm:grid-cols-2">
                  <Slider label="Speed" value={s.speed} min={0.5} max={1.5} step={0.01} display={`${s.speed.toFixed(2)}×`} onChange={(v) => update({ speed: v })} />
                  <Slider label="Reverb" value={s.reverb} min={0} max={1} step={0.01} display={s.reverb ? `${Math.round(s.reverb * 100)}%` : "Off"} onChange={(v) => update({ reverb: v })} />
                  <Slider label="Bass" value={s.bass} min={0} max={15} step={0.5} display={s.bass ? `+${s.bass} dB` : "Off"} onChange={(v) => update({ bass: v })} />
                  <Slider label="Fade in" value={s.fadeIn} min={0} max={fadeMax} step={0.1} display={s.fadeIn ? `${s.fadeIn.toFixed(1)} s` : "Off"} onChange={(v) => update({ fadeIn: v }, true)} />
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium text-ink">
                    Replace the original
                    <Switch on={replace} onChange={setReplace} label="Replace the original" />
                  </label>
                  <Slider label="Fade out" value={s.fadeOut} min={0} max={fadeMax} step={0.1} display={s.fadeOut ? `${s.fadeOut.toFixed(1)} s` : "Off"} onChange={(v) => update({ fadeOut: v }, true)} />
                </div>
              ) : (
                <div key="taps" className={`anim-view mx-auto w-full max-w-md px-4 ${s ? "" : "pointer-events-none opacity-40"}`}>
                  <Segmented
                    wide
                    value={s ? speedName(s.speed) : "normal"}
                    onChange={(v) => update({ speed: SPEEDS[v] })}
                    options={[
                      { value: "slowed", label: "Slowed" },
                      { value: "normal", label: "Normal" },
                      { value: "fast", label: "Sped up" },
                    ]}
                  />
                  <div className="mt-4 grid h-16 grid-cols-3">
                    {effects?.map(({ label, icon: Icon, on, tap }) => (
                      <button
                        key={label}
                        onClick={tap}
                        aria-pressed={on}
                        className={`flex flex-col items-center justify-center gap-1.5 text-xs font-medium ${on ? "text-accent" : "text-muted hover:text-ink"}`}
                      >
                        <Icon className="h-6 w-6" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {confirmLeave && (
        <ConfirmDialog
          title="Leave without saving?"
          confirmLabel="Leave"
          destructive
          onCancel={() => setConfirmLeave(false)}
          onConfirm={onClose}
        />
      )}
    </div>,
    document.body
  );
}

/** a time you can also type: 1:23.4 or 83.4 */
function TimeField({ label, value, right, onChange }: { label: string; value: number; right?: boolean; onChange: (t: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    const m = /^\s*(?:(\d+):)?(\d+(?:[.,]\d+)?)\s*$/.exec(text ?? "");
    if (m) onChange(Number(m[1] ?? 0) * 60 + Number(m[2].replace(",", ".")));
    setText(null);
  };
  return (
    <input
      value={text ?? formatTenths(value)}
      inputMode="decimal"
      aria-label={label}
      onFocus={(e) => {
        setText(formatTenths(value));
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`-mx-2 w-20 rounded-lg bg-transparent px-2 py-1 outline-none hover:bg-ink/6 focus:bg-ink/10 focus:text-ink ${right ? "text-right" : ""}`}
    />
  );
}
