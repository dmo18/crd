import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Chevron, IconTile, type Feature } from "./icons";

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
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 py-2 text-center text-[0.9375rem] leading-tight font-semibold select-none",
  TRANSITION,
  PRESS,
  "disabled:pointer-events-none disabled:bg-surface-2 disabled:text-muted disabled:shadow-none",
  "aria-disabled:pointer-events-none aria-disabled:bg-surface-2 aria-disabled:text-muted aria-disabled:shadow-none",
);
const BUTTON_VARIANTS = {
  primary: cx(
    "bg-accent text-accent-text shadow-accent",
    "hover:bg-accent-hover active:bg-accent-pressed active:shadow-recessed",
  ),
  secondary: cx(
    "bg-surface text-text shadow-control",
    "hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
    "selected:bg-accent-soft selected:text-accent-ink selected:shadow-recessed",
  ),
  danger: cx(
    "bg-surface text-danger shadow-control",
    "hover:bg-surface-hover active:bg-danger-soft active:shadow-recessed",
  ),
  ghost: cx(
    "text-accent",
    "hover:bg-surface-2 active:bg-surface-2 active:shadow-recessed",
    "selected:bg-accent-soft selected:text-accent-ink",
    "disabled:bg-transparent aria-disabled:bg-transparent",
  ),
} as const;
type Variant = keyof typeof BUTTON_VARIANTS;

/** The class string a Button of this variant gets, for the rare control that cannot be a Button (a file picker label). */
export function buttonClass(variant: Variant = "primary", className?: string) {
  // A size or side padding in className replaces the default one (two would fight in the CSS).
  let base = BUTTON_BASE;
  if (className && /(^|\s)text-(xs|sm|base|lg|xl|\[)/.test(className)) base = base.replace(" text-[0.9375rem] ", " ");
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
  /** The default panel: same color as the page, lifted by its shadows. */
  raised: "rounded-card bg-surface shadow-raised",
  /** A group inside a raised card, or a quiet panel on the page: a hairline, no shadow. */
  flat: "rounded-card border border-border bg-surface",
  /** A well pressed into its card: read-only facts, notes, previews. */
  recessed: "rounded-control bg-surface-2 shadow-recessed",
} as const;

/** Padding set in `className` (p-0, p-3, p-5 ...) replaces the default 14px; two `p-` classes would fight. */
const HAS_PADDING = /(^|\s)p-/;

export function Card({ className, level = "raised", ...props }: ComponentProps<"div"> & { level?: keyof typeof CARD_LEVELS }) {
  return <div {...props} className={cx(!HAS_PADDING.test(className ?? "") && "p-3.5", CARD_LEVELS[level], className)} />;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-3 pb-3">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-[-0.025em] text-balance">{title}</h1>
        {subtitle ? <p className="pt-0.5 text-[0.8125rem] text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

/**
 * The small uppercase label above a group of rows or inside a card
 * (12px, semibold, spaced, muted), with an optional link or button on the right.
 */
export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className={cx("flex items-center justify-between gap-3 px-1", action ? "min-h-11" : "min-h-6")}>
      <h2 id={id} className="min-w-0 text-xs font-semibold tracking-[0.05em] text-muted uppercase">{children}</h2>
      {action ? <div className="shrink-0 text-sm whitespace-nowrap">{action}</div> : null}
    </div>
  );
}

/** A labeled group of rows: the section label, then the rows with 12px between them. */
export function RowGroup({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex flex-col gap-2", className)}>
      {title ? <SectionTitle action={action}>{title}</SectionTitle> : null}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

const BADGE_TONES = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent-ink",
  success: "bg-success-soft text-success",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  gold: "bg-gold-soft text-gold",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[0.71875rem] leading-4 font-semibold whitespace-nowrap", BADGE_TONES[tone])}>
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
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-surface px-3.5 text-[0.8125rem] font-medium whitespace-nowrap text-text shadow-control",
  TRANSITION,
  PRESS,
  "hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
  "selected:bg-accent-soft selected:font-semibold selected:text-accent-ink selected:shadow-recessed",
);

/**
 * One option in a row or grid of choices (kind of item, a "Show" filter, a
 * radio in a box). Same states as a chip, with control corners. Works on a
 * Link with aria-current, a button with aria-pressed, or a label holding a
 * radio or checkbox (selected while it is checked).
 */
export const SEGMENT_CLASS = cx(
  "flex min-h-11 items-center justify-center gap-2 rounded-control bg-surface px-3 py-2 text-center text-[0.8125rem] leading-tight font-medium text-text shadow-control",
  TRANSITION,
  PRESS,
  "hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
  "selected:bg-accent-soft selected:font-semibold selected:text-accent-ink selected:shadow-recessed",
);

/** A tappable row: its own raised pill (radius 14, at least 52px tall). Rows in a list sit 12px apart. */
export const ROW_CLASS = cx(
  "flex min-h-[3.25rem] items-center gap-3 rounded-row bg-surface px-3.5 py-2 text-left shadow-control",
  TRANSITION,
  "hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed",
);

/** The title and one-line subtitle inside a row. */
export function RowText({ title, subtitle, className }: { title: ReactNode; subtitle?: ReactNode; className?: string }) {
  return (
    <span className={cx("flex min-w-0 flex-1 flex-col", className)}>
      <span className="truncate text-[0.96875rem] leading-snug font-medium">{title}</span>
      {subtitle ? <span className="truncate text-[0.78125rem] leading-snug text-muted">{subtitle}</span> : null}
    </span>
  );
}

/** A count in a row: a small accent-soft pill. */
export function CountBadge({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <span className="tabular shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">
      {children}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}

/**
 * A row that opens a page: colored icon tile, title, one-line subtitle,
 * optional count, chevron. `download` makes it a plain link to a file.
 */
export function NavRow({ href, feature, title, subtitle, count, countLabel, detail, label, download, className }: {
  href: string; feature?: Feature; title: ReactNode; subtitle?: ReactNode; count?: ReactNode; countLabel?: string;
  /** A short figure on the right, such as a value. */
  detail?: ReactNode;
  /** The accessible name, when it should differ from the title. */
  label?: string; download?: boolean; className?: string;
}) {
  const inner = (
    <>
      {feature ? <IconTile feature={feature} /> : null}
      <RowText title={title} subtitle={subtitle} />
      {detail != null ? <span className="tabular shrink-0 text-[0.875rem] font-semibold">{detail}</span> : null}
      {count != null ? <CountBadge label={countLabel}>{count}</CountBadge> : null}
      <Chevron />
    </>
  );
  if (download) return <a href={href} download aria-label={label} className={cx(ROW_CLASS, className)}>{inner}</a>;
  return <Link href={href} aria-label={label} className={cx(ROW_CLASS, className)}>{inner}</Link>;
}

/**
 * A row that opens in place: same raised pill as a NavRow, and its content
 * (a short form, a few facts) folds out below the title. Closed at first.
 */
export function DisclosureRow({ feature, title, subtitle, children, className, open }: {
  feature?: Feature; title: ReactNode; subtitle?: ReactNode; children: ReactNode; className?: string; open?: boolean;
}) {
  return (
    <details open={open} className={cx("rounded-row bg-surface shadow-control", className)}>
      <summary className={cx("min-h-[3.25rem] gap-3 rounded-row px-3.5 py-2", TRANSITION, "hover:bg-surface-hover")}>
        {feature ? <IconTile feature={feature} /> : null}
        <RowText title={title} subtitle={subtitle} />
      </summary>
      <div className="flex flex-col gap-3 px-3.5 pt-1 pb-3.5">{children}</div>
    </details>
  );
}

/** A recessed tile with a small label and a number, used three across under a hero figure. */
export function StatTile({ label, value, href }: { label: string; value: ReactNode; href?: string }) {
  const body = (
    <>
      <span className="truncate text-[0.6875rem] font-medium text-muted">{label}</span>
      <span className="tabular truncate text-[0.9375rem] font-semibold">{value}</span>
    </>
  );
  const cls = "flex min-h-11 min-w-0 flex-col justify-center rounded-control bg-surface-2 px-2.5 py-2 shadow-recessed";
  return href ? <Link href={href} className={cx(cls, "transition-colors hover:bg-surface-hover")}>{body}</Link> : <div className={cls}>{body}</div>;
}

const SHEET_BASE =
  "m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col overflow-hidden rounded-sheet border bg-surface p-0 text-text shadow-float backdrop:bg-scrim";
/** A modal sheet (`<dialog>`): add `open:flex` and the layout you need. */
export const SHEET_CLASS = cx(SHEET_BASE, "border-border");
/** A sheet that asks before something cannot be undone: same as SHEET_CLASS with a red edge. */
export const SHEET_DANGER_CLASS = cx(SHEET_BASE, "border-danger/40");
/** The title row at the top of a sheet. */
export const SHEET_HEAD_CLASS = "flex items-center justify-between gap-3 border-b border-border px-4 py-2";
/** The button row at the bottom of a sheet. */
export const SHEET_FOOT_CLASS = "grid grid-cols-2 gap-3 border-t border-border bg-surface px-4 py-3";

/** The bar that sits just above the tab bar while something is selected. Height of the tab bar: 3.75rem. */
export const ACTION_BAR_CLASS =
  "fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 mx-auto w-full max-w-xl border-t border-border bg-bar p-3 shadow-bar backdrop-blur-md lg:max-w-3xl lg:rounded-t-sheet lg:border";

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
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={htmlFor} className="px-0.5 text-[0.8125rem] font-semibold">{label}{check ? <span className="sr-only"> (check this, the reader was not sure)</span> : null}</label>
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
  neutral: "bg-surface-2 text-text shadow-recessed",
  accent: "bg-accent-soft text-accent-ink",
  success: "bg-success-soft text-success",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  gold: "bg-gold-soft text-gold",
} as const;

export function Notice({ tone = "neutral", children }: { tone?: keyof typeof NOTICE_TONES; children: ReactNode }) {
  return <div className={cx("rounded-control px-3 py-2 text-[0.8125rem] leading-relaxed", NOTICE_TONES[tone])}>{children}</div>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-5 py-7 text-center">
      <div aria-hidden="true" className="mb-1 flex size-11 items-center justify-center rounded-full bg-surface-2 text-muted shadow-recessed">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </svg>
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-xs text-[0.8125rem] text-muted">{body}</p>
      {action}
    </Card>
  );
}
