import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Small shared building blocks so every screen looks and behaves the same.
 * All tap targets are at least 44px tall. Use these before writing new markup.
 */

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const BUTTON_BASE =
  "inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-xl px-4 text-center leading-tight text-[15px] font-semibold tracking-[-0.01em] disabled:opacity-45 disabled:pointer-events-none";
const BUTTON_VARIANTS = {
  primary: "bg-accent text-accent-text shadow-accent hover:bg-accent-strong active:scale-[0.98]",
  secondary: "border border-hairline bg-surface text-text shadow-raised hover:bg-surface-2 active:scale-[0.98] active:shadow-inset",
  danger: "border border-danger/30 bg-danger-soft text-danger hover:border-danger/60 active:scale-[0.98]",
  ghost: "text-accent hover:bg-accent-soft",
} as const;
type Variant = keyof typeof BUTTON_VARIANTS;

/** The class list of a button, for links and labels that should look like one. */
export function buttonClass(variant: Variant = "primary", className?: string) {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className);
}

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button {...props} className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className)} />;
}

export function LinkButton({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className)} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cx("panel p-4", className)} />;
}

export function PageHeader({ title, subtitle, action, eyebrow }: { title: string; subtitle?: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <header className="flex items-end justify-between gap-3 pt-2 pb-5">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow pb-1">{eyebrow}</p> : null}
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.025em] text-balance">{title}</h1>
        {subtitle ? <p className="pt-1.5 text-[15px] text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

const BADGE_TONES = {
  neutral: "bg-surface-3 text-muted",
  accent: "bg-accent-soft text-accent",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  gold: "bg-gold-soft text-gold",
} as const;

const NOTICE_TONES = {
  neutral: "border-hairline bg-surface-2 text-muted",
  accent: "border-accent/20 bg-accent-soft text-accent",
  warn: "border-warn/25 bg-warn-soft text-warn",
  danger: "border-danger/25 bg-danger-soft text-danger",
  gold: "border-gold/25 bg-gold-soft text-gold",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] leading-4 font-semibold tracking-[0.01em] whitespace-nowrap", BADGE_TONES[tone])}>
      {children}
    </span>
  );
}

export const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-base text-text shadow-inset placeholder:text-subtle";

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
        <label htmlFor={htmlFor} className="text-[13px] font-semibold text-text/85">{label}{check ? <span className="sr-only"> (check this, the reader was not sure)</span> : null}</label>
        {check ? <span aria-hidden="true"><Badge tone="warn">Check this</Badge></span> : null}
      </div>
      {check && why ? <p className="text-xs font-semibold text-warn">{why}</p> : null}
      {children}
      {hint && !error ? <p className="text-xs text-muted">{hint}</p> : null}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return <div className={cx("rounded-xl border px-3.5 py-2.5 text-sm", NOTICE_TONES[tone])}>{children}</div>;
}

/** A titled group inside a screen: small heading, optional link on the right. */
export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cx("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span aria-hidden="true" className="well grid size-14 place-items-center rounded-2xl text-accent">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.5" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>
      </span>
      <h2 className="text-[17px] font-semibold">{title}</h2>
      <p className="max-w-xs text-sm text-muted">{body}</p>
      {action}
    </Card>
  );
}

/** The app's mark: a card in a soft accent tile. */
export function BrandMark({ size = 56 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-[28%] bg-gradient-to-br from-accent to-accent-strong text-accent-text shadow-accent"
    >
      <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="6" y="3" width="12" height="18" rx="2.2" />
        <path d="M9 7.5h6M9 17h3.5" />
        <circle cx="12" cy="12" r="2.2" />
      </svg>
    </span>
  );
}

const ICON_TONES = {
  accent: "bg-accent-soft text-accent",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  gold: "bg-gold-soft text-gold",
  neutral: "bg-surface-3 text-muted",
} as const;

/** A grouped list of links, like a settings screen. Rows are separated by hairlines. */
export function NavList({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title ? <h2 className="eyebrow px-1">{title}</h2> : null}
      <ul className="panel divide-y divide-hairline overflow-hidden p-0">{children}</ul>
    </section>
  );
}

/** One row of a NavList: icon, title, optional line under it, and a chevron. */
export function NavRow({ href, title, body, icon, tone = "accent", download }: {
  href: string; title: string; body?: string; icon: ReactNode; tone?: keyof typeof ICON_TONES;
  /** A file download (a plain link, not page navigation). */
  download?: boolean;
}) {
  const inner = (
    <>
      <span aria-hidden="true" className={cx("grid size-9 shrink-0 place-items-center rounded-[10px]", ICON_TONES[tone])}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {body ? <span className="block text-[13px] leading-snug text-muted">{body}</span> : null}
      </span>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-subtle"><path d="M9 6l6 6-6 6" /></svg>
    </>
  );
  const rowClass = "flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2 active:bg-surface-3";
  return (
    <li>
      {download ? <a href={href} download className={rowClass}>{inner}</a> : <Link href={href} className={rowClass}>{inner}</Link>}
    </li>
  );
}
