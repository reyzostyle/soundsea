// Class strings shared by every screen; the matching components live in components/ui.tsx.

export const ui = {
  /** content column: every view lines up on the same left edge */
  page: "mx-auto w-full max-w-3xl",
  btnPrimary:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-on-brand transition duration-150 hover:bg-brand-hover active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
  btnSecondary:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink/8 px-5 text-sm font-medium text-ink transition duration-150 hover:bg-ink/14 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
  btnIcon:
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink/8 text-ink transition duration-150 hover:bg-ink/14 active:scale-95",
  /** pill-shaped text field; put an icon and an <input className={ui.fieldInput}> inside */
  field:
    "flex h-12 items-center gap-2 rounded-full bg-ink/8 px-4 transition-colors focus-within:bg-ink/12",
  fieldInput: "h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted/70",
  /** a track row in any list */
  row: "group flex items-center gap-3 rounded-xl px-3 py-2 transition duration-150 hover:bg-ink/6",
};
