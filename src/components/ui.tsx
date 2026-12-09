import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Small shared building blocks so every screen looks and behaves the same.
 * All tap targets are at least 44px tall. Use these before writing new markup.
 * The rules behind the look (tokens, elevation, states) are in docs/DESIGN.md.
 */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/**
 * Every control moves through the same states: rest, hover, pressed (sinks
 * into the surface), selected (accent tint, via aria-pressed, aria-current,
 * aria-selected or a checked input inside), keyboard focus (accent ring from
 * globals.css) and disabled (flat grey, no shadow, still readable).
 */
const PRESS = "motion-safe:active:translate-y-px";
const TRANSITION = "transition-[background-color,border-color,color,box-shadow,transform]";

const BUTTON_BASE = cx(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 py-2 text-center text-base leading-tight font-semibold select-none",
  TRANSITION,
  PRESS,
  "disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-2 disabled:text-muted disabled:shadow-none",
  "aria-disabled:pointer-events-none aria-disabled:border-transparent aria-disabled:bg-surface-2 aria-disabled:text-muted aria-disabled:shadow-none",
);
const BUTTON_VARIANTS = {
  primary: cx(
    "border border-transparent bg-accent text-accent-text shadow-accent",
    "hover:bg-accent-hover active:bg-accent-pressed active:shadow-recessed",
  ),
  secondary: cx(
    "border border-border bg-surface text-text shadow-control",
    "hover:border-border-strong/60 hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
    "selected:border-accent selected:bg-accent-soft selected:text-accent selected:shadow-recessed",
  ),
  danger: cx(
    "border border-danger/40 bg-danger-soft text-danger shadow-control",
    "hover:border-danger active:shadow-recessed",
  ),
  ghost: cx(
    "border border-transparent text-accent",
    "hover:bg-accent-soft active:bg-accent-soft active:shadow-recessed",
    "selected:bg-accent-soft",
    "disabled:bg-transparent aria-disabled:bg-transparent",
  ),
} as const;
type Variant = keyof typeof BUTTON_VARIANTS;

/** The class string a Button of this variant gets, for the rare control that cannot be a Button (a file picker label). */
export function buttonClass(variant: Variant = "primary", className?: string) {
  // A size or side padding in className replaces the default one (two would fight in the CSS).
  let base = BUTTON_BASE;
  if (className && /(^|\s)text-(xs|sm|lg|xl)/.test(className)) base = base.replace(" text-base ", " ");
  if (className && /(^|\s)px-/.test(className)) base = base.replace(" px-4 ", " ");
  if (className && /(^|\s)text-left/.test(className)) base = base.replace(" justify-center ", " justify-start ").replace(" text-center ", " ");
  return cx(base, BUTTON_VARIANTS[variant], className);
}

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button {...props} className={buttonClass(variant, className)} />;
}

export function LinkButton({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={buttonClass(variant, className)} />;
}

const CARD_LEVELS = {
  /** The default panel: lifted off the page. */
  raised: "border border-border/70 bg-surface shadow-raised",
  /** A group inside a raised card, or a quiet panel on the page. */
  flat: "border border-border bg-surface",
  /** A well pressed into its card: read-only facts, notes, previews. */
  recessed: "bg-surface-2 shadow-recessed",
} as const;

/** Padding set in `className` (p-0, p-3, p-5 ...) replaces the default 16px; two `p-` classes would fight. */
const HAS_PADDING = /(^|\s)p-/;

export function Card({ className, level = "raised", ...props }: ComponentProps<"div"> & { level?: keyof typeof CARD_LEVELS }) {
  return <div {...props} className={cx("rounded-card", !HAS_PADDING.test(className ?? "") && "p-4", CARD_LEVELS[level], className)} />;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 pt-1 pb-5">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">{title}</h1>
        {subtitle ? <p className="pt-1.5 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

/** A heading for a group of content inside a page or card, with an optional link or button on the right. */
export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h2 id={id} className="min-w-0 text-lg font-semibold tracking-tight">{children}</h2>
      {action ? <div className="shrink-0 whitespace-nowrap">{action}</div> : null}
    </div>
  );
}

const BADGE_TONES = {
  neutral: "bg-surface-2 text-muted ring-border",
  accent: "bg-accent-soft text-accent ring-accent/20",
  warn: "bg-warn-soft text-warn ring-warn/25",
  danger: "bg-danger-soft text-danger ring-danger/25",
  gold: "bg-gold-soft text-gold ring-gold/25",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset", BADGE_TONES[tone])}>
      {children}
    </span>
  );
}

/** Text inputs, selects and textareas: a soft recessed well with a clear 3:1 outline. */
export const INPUT_CLASS = cx(
  "min-h-11 w-full rounded-control border border-border-strong bg-field px-3 text-base text-text shadow-recessed placeholder:text-muted",
  "transition-[border-color,box-shadow] hover:border-muted focus:border-accent",
  "aria-[invalid=true]:border-danger disabled:border-border disabled:bg-surface-2 disabled:text-muted disabled:shadow-none",
);

/**
 * A pill you tap to switch a filter or view on and off. Mark the one that is
 * on with aria-current (links) or aria-pressed (buttons); the look follows.
 */
export const CHIP_CLASS = cx(
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-semibold whitespace-nowrap text-text shadow-control",
  TRANSITION,
  PRESS,
  "hover:border-border-strong/60 hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
  "selected:border-accent selected:bg-accent-soft selected:text-accent selected:shadow-none",
);

/**
 * One option in a row or grid of choices (kind of item, a "Show" filter, a
 * radio in a box). Same states as a chip, with control corners. Works on a
 * Link with aria-current, a button with aria-pressed, or a label holding a
 * radio or checkbox (selected while it is checked).
 */
export const SEGMENT_CLASS = cx(
  "flex min-h-11 items-center justify-center gap-2 rounded-control border border-border bg-surface px-3 py-2 text-center text-sm leading-tight font-semibold text-text shadow-control",
  TRANSITION,
  PRESS,
  "hover:border-border-strong/60 hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
  "selected:border-accent selected:bg-accent-soft selected:text-accent selected:shadow-none",
);

/** A tappable row inside a card (a breakdown line, a setting, a list entry that opens a page). */
export const ROW_CLASS = cx(
  "flex min-h-11 items-center gap-3 rounded-control border border-border/70 bg-surface px-3 py-2.5 shadow-control",
  TRANSITION,
  "hover:border-border-strong/50 hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
);

const SHEET_BASE =
  "m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col overflow-hidden rounded-sheet border bg-surface p-0 text-text shadow-float backdrop:bg-scrim";
/** A modal sheet (`<dialog>`): add `open:flex` and the layout you need. */
export const SHEET_CLASS = cx(SHEET_BASE, "border-border/70");
/** A sheet that asks before something cannot be undone: same as SHEET_CLASS with a red edge. */
export const SHEET_DANGER_CLASS = cx(SHEET_BASE, "border-danger/40");
/** The title row at the top of a sheet. */
export const SHEET_HEAD_CLASS = "flex items-center justify-between gap-3 border-b border-border px-4 py-2";
/** The button row at the bottom of a sheet. */
export const SHEET_FOOT_CLASS = "grid grid-cols-2 gap-3 border-t border-border bg-surface px-4 py-3";

/** The bar that sits just above the tab bar while something is selected. Height of the tab bar: 3.75rem. */
export const ACTION_BAR_CLASS =
  "fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 mx-auto w-full max-w-xl border-t border-border bg-surface/95 p-3 shadow-bar backdrop-blur-md lg:max-w-3xl lg:rounded-t-sheet lg:border";

/** A quiet link back to the page above, with a left chevron. Same height as a button. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass("ghost", "-ml-1.5 self-start pr-3 pl-1.5")}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 6l-6 6 6 6" />
      </svg>
      {children}
    </Link>
  );
}

/** A labeled form control. Pass the input, select or textarea as children. */
export function Field({ label, hint, error, htmlFor, check, why, children }: {
  label: string; hint?: string; error?: string | null; htmlFor: string;
  /** With `check`: the reason in plain words, shown under the label. */
  why?: string | null;
  /** Marks a value the reader was not sure of: a small "Check this" beside the label. */
  check?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={htmlFor} className="text-sm font-semibold">{label}{check ? <span className="sr-only"> (check this, the reader was not sure)</span> : null}</label>
        {check ? <span aria-hidden="true"><Badge tone="warn">Check this</Badge></span> : null}
      </div>
      {check && why ? <p className="text-xs font-semibold text-warn">{why}</p> : null}
      {children}
      {hint && !error ? <p className="text-xs text-muted">{hint}</p> : null}
      {error ? <p role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
    </div>
  );
}

const NOTICE_TONES = {
  neutral: "border-border bg-surface-2 text-text",
  accent: "border-accent/25 bg-accent-soft text-accent",
  warn: "border-warn/25 bg-warn-soft text-warn",
  danger: "border-danger/30 bg-danger-soft text-danger",
  gold: "border-gold/25 bg-gold-soft text-gold",
} as const;

export function Notice({ tone = "neutral", children }: { tone?: keyof typeof NOTICE_TONES; children: ReactNode }) {
  return <div className={cx("rounded-control border px-3.5 py-2.5 text-sm leading-relaxed", NOTICE_TONES[tone])}>{children}</div>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div aria-hidden="true" className="mb-1 flex size-14 items-center justify-center rounded-full bg-surface-2 text-muted shadow-recessed">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-xs text-sm text-muted">{body}</p>
      {action}
    </Card>
  );
}
