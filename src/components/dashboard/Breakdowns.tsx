import Link from "next/link";
import { Chevron } from "@/components/icons";
import { NavRow, RowGroup } from "@/components/ui";
import type { BreakdownBy, GroupStat } from "@/lib/items/stats";
import type { SetStat } from "@/lib/sets/view";
import { SPORT_LABELS } from "@/lib/items/labels";
import { formatCents } from "@/lib/money";
import type { Sport } from "@/db/schema";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** A line inside an open section: hairline above, name and units on the left, value on the right. */
const lineClass = "flex min-h-11 items-center gap-3 border-t border-border px-1 py-1.5 first:border-t-0 transition-colors hover:text-accent";

function Line({ href, title, units, value }: { href: string; title: string; units: number; value: number }) {
  return (
    <Link href={href} className={lineClass}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.875rem] font-medium">{title}</span>
        <span className="block text-xs text-muted">{plural(units, "unit", "units")}</span>
      </span>
      <span className="tabular shrink-0 text-[0.875rem] font-semibold">{formatCents(value)}</span>
      <Chevron />
    </Link>
  );
}

/** Where a row leads: the Inventory list filtered that way. */
export function breakdownHref(by: BreakdownBy, label: string): string {
  return `/items?${new URLSearchParams({ [by]: label }).toString()}`;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <details className="rounded-row bg-surface shadow-control">
      <summary className="min-h-12 rounded-row px-3.5 text-[0.9375rem] font-medium transition-colors hover:bg-surface-hover">
        <span className="flex-1">{title}</span>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </summary>
      <div className="mx-2 mb-2 flex flex-col rounded-control bg-surface-2 px-2 shadow-recessed">{children}</div>
    </details>
  );
}

function Rows({ by, rows }: { by: BreakdownBy; rows: GroupStat[] }) {
  if (rows.length === 0) return <p className="px-1 py-2 text-sm text-muted">Nothing to show yet.</p>;
  return (
    <>
      {rows.map((r) => (
        <Line key={r.label} href={breakdownHref(by, r.label)} title={by === "sport" ? SPORT_LABELS[r.label as Sport] ?? r.label : r.label} units={r.units} value={r.valueCents} />
      ))}
    </>
  );
}

/** "By set": each row opens its set page (owned, missing and wanted cards). */
function SetRows({ rows }: { rows: SetStat[] }) {
  if (rows.length === 0) return <p className="px-1 py-2 text-sm text-muted">Nothing to show yet.</p>;
  return (
    <>
      {rows.map((r) => <Line key={r.key} href={`/sets/${r.key}`} title={r.label} units={r.units} value={r.valueCents} />)}
      <Link href="/sets" className="inline-flex min-h-11 items-center border-t border-border px-1 text-[0.875rem] font-semibold text-accent">See all sets</Link>
    </>
  );
}

/** Home: totals by sport, player, team and set, raw against graded, and the unpriced count. Each section starts closed. */
export function Breakdowns({ sports, players, teams, sets, graded, raw, noPrice, gone }: {
  sports: GroupStat[]; players: GroupStat[]; teams: GroupStat[]; sets: SetStat[];
  graded: GroupStat; raw: GroupStat; noPrice: number; gone: number;
}) {
  return (
    <RowGroup title="Break it down">
      <Section title="By sport"><Rows by="sport" rows={sports} /></Section>
      <Section title="By player" hint="Top 10"><Rows by="player" rows={players} /></Section>
      <Section title="By team" hint="Top 10"><Rows by="team" rows={teams} /></Section>
      <Section title="By set" hint="Top 10"><SetRows rows={sets} /></Section>
      <Section title="Raw against graded">
        <Line href="/items?grading=raw" title="Raw cards" units={raw.units} value={raw.valueCents} />
        <Line href="/items?grading=graded" title="Graded" units={graded.units} value={graded.valueCents} />
      </Section>
      <NavRow href="/items?value=none" title="No price yet" detail={noPrice.toLocaleString("en-US")} />
      {gone > 0 ? <NavRow href="/items?status=gone" title="Sold and removed" detail={gone.toLocaleString("en-US")} /> : null}
    </RowGroup>
  );
}
