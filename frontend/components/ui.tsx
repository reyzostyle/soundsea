// One set of building blocks for every screen. Before this, each view wrote its own
// header, field, buttons and switch, and they had drifted: three content widths, two
// button heights, two radii on buttons, two looks for the same segmented switch.
// Change the look here, not in the views.

import { MusicIcon } from "./Icons";

export function PageHeader({
  title,
  subtitle,
  aside,
  before,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** small thing at the right edge, such as a count */
  aside?: React.ReactNode;
  /** small thing left of the title, such as a back button */
  before?: React.ReactNode;
}) {
  return (
    <header className="mb-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {before}
          <h1 className="flex min-w-0 items-center gap-2.5 truncate text-[28px] leading-tight font-medium tracking-tight">{title}</h1>
        </div>
        {aside && <div className="shrink-0 text-sm text-muted tabular-nums">{aside}</div>}
      </div>
      {subtitle && <p className="mt-1 max-w-xl text-sm leading-relaxed text-balance text-muted">{subtitle}</p>}
    </header>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <MusicIcon className="h-8 w-8 text-muted/60" />
      <p className="max-w-xs text-sm leading-relaxed text-balance text-muted">{children}</p>
    </div>
  );
}

/** two-way switch whose knob slides between the options */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
}) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="relative flex w-fit rounded-full border border-line bg-panel p-1">
      <span
        className="absolute inset-y-1 left-1 rounded-full bg-elevated transition-transform duration-300 ease-out"
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${i * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`relative z-10 flex w-24 items-center justify-center gap-1.5 rounded-full py-1.5 text-sm font-medium transition-colors ${
            o.value === value ? "text-ink" : "text-muted hover:text-ink"
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium disabled:opacity-40 ${
        on ? "bg-ink text-app" : "bg-ink/8 text-ink hover:bg-ink/14"
      }`}
    >
      {children}
    </button>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full ${on ? "bg-ink" : "bg-ink/15"}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full shadow transition-transform duration-200 ${on ? "translate-x-5 bg-app" : "bg-white"}`}
      />
    </button>
  );
}

/** three bars that move while something plays */
export function Equalizer({ playing, className = "" }: { playing: boolean; className?: string }) {
  return (
    <span aria-hidden className={`eq ${playing ? "" : "eq-still"} ${className}`}>
      <i />
      <i />
      <i />
    </span>
  );
}
