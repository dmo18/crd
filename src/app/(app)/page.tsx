import Link from "next/link";
import { ValueChart } from "@/components/dashboard/ValueChart";
import { DecadeBars } from "@/components/dashboard/DecadeBars";
import { Breakdowns } from "@/components/dashboard/Breakdowns";
import { ItemRow } from "@/components/items/ItemRow";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui";
import { recognitionMode } from "@/lib/env";
import { requireOwner } from "@/lib/auth/guard";
import { BREAKDOWN_TOP, breakdownBy, decadeBreakdown, goneCount, gradedSplit, highlights, kindBreakdown, recentItems, topItems } from "@/lib/items/stats";
import { formatCents } from "@/lib/money";
import { summarize } from "@/lib/scans/view";
import { setBreakdown } from "@/lib/sets/view";
import { collectionTotals, getSnapshots, recordSnapshot, valueSplit } from "@/lib/valuation/snapshots";

export const dynamic = "force-dynamic";

const KIND_ROWS = [
  { kind: "card", label: "Cards" },
  { kind: "sealed", label: "Sealed" },
  { kind: "bulk", label: "Bulk lots" },
] as const;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const linkClass = "inline-flex min-h-11 items-center text-base font-semibold text-accent";

export default async function Home() {
  await requireOwner();
  try {
    recordSnapshot();
  } catch {
    // The chart just misses today if this fails; the page still works.
  }

  const totals = collectionTotals();
  if (totals.itemCount === 0) {
    return (
      <>
        <PageHeader title="Card Vault" />
        <EmptyState
          title="Start your collection"
          body="Take a photo of a card, a pack or a box and it will show up here."
          action={<LinkButton href="/scan">Scan your first card</LinkButton>}
        />
      </>
    );
  }

  const hl = highlights();
  const split = valueSplit();
  const mode = recognitionMode();
  const kinds = kindBreakdown();
  const snapshots = getSnapshots(90);
  const top = summarize(topItems(5));
  const recent = summarize(recentItems(5));
  const decades = decadeBreakdown();
  const showDecades = decades.some((d) => d.label !== "Unknown");

  const tiles = [
    { label: "Rookies", count: hl.rookies, href: "/items?rookie=1" },
    { label: "Key cards", count: hl.keyCards, href: "/items?tier=key,grail" },
    { label: "Worth grading", count: hl.worthGrading, href: null },
    { label: "No value yet", count: hl.noValue, href: "/items?value=none" },
  ].filter((t) => t.count > 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Your collection" title="Card Vault" />

      <Card className="relative flex flex-col gap-2 overflow-hidden bg-gradient-to-br from-surface via-surface to-accent-soft p-5">
        <h2 className="eyebrow">Collection value</h2>
        <p className="tabular text-[40px] leading-none font-bold tracking-[-0.03em] break-words">{formatCents(totals.totalValueCents)}</p>
        <p className="text-sm text-muted">
          {plural(totals.itemCount, "item", "items")} · {plural(totals.unitCount, "card and product", "cards and products")}
        </p>
        {split.guideCents > 0 ? (
          <p className="mt-1 rounded-xl bg-surface-2/80 px-3 py-2 text-[13px] text-muted shadow-inset">
            Your own values: <span className="tabular font-semibold text-text">{formatCents(split.ownCents)}</span>
            {" · "}Price guide (rough): <span className="tabular font-semibold text-text">{formatCents(split.guideCents)}</span>
            {split.otherCents > 0 ? <>{" · "}Other estimates: <span className="tabular font-semibold text-text">{formatCents(split.otherCents)}</span></> : null}
          </p>
        ) : null}
        {mode === "sample" ?<Notice tone="warn">These are sample cards for trying the app.</Notice> : null}
        {mode === "free" && hl.noValue > 0 ? (
          <Notice tone="accent">
            <Link href="/items?value=none&sort=newest" className="flex min-h-11 items-center font-semibold">
              {plural(hl.noValue, "item needs", "items need")} a value. Tap to see them. Check Review for anything the reader was not sure of.
            </Link>
          </Notice>
        ) : null}
      </Card>

      {hl.needsReview > 0 ? (
        <Link href="/review" className="panel flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{plural(hl.needsReview, "item needs", "items need")} a quick look</span>
            <span className="block text-[13px] text-muted">Open Review to check them</span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-subtle"><path d="M9 6l6 6-6 6" /></svg>
        </Link>
      ) : null}

      <Card className="flex flex-col gap-3">
        <h2 className="text-[17px] font-semibold">Value over time</h2>
        <ValueChart snapshots={snapshots} />
      </Card>

      <Card className="flex flex-col gap-1">
        <h2 className="pb-2 text-[17px] font-semibold">What you have</h2>
        {KIND_ROWS.map(({ kind, label }) => {
          const k = kinds.find((x) => x.kind === kind);
          return (
            <Link
              key={kind}
              href={`/items?kind=${kind}`}
              className="flex min-h-11 items-center justify-between gap-3 tile px-3 py-2"
            >
              <span className="min-w-0">
                <span className="block font-semibold">{label}</span>
                <span className="block text-sm text-muted">{plural(k?.units ?? 0, "unit", "units")}</span>
              </span>
              <span className="tabular font-semibold">{formatCents(k?.valueCents ?? 0)}</span>
            </Link>
          );
        })}
      </Card>

      <Breakdowns
        sports={breakdownBy("sport", 20)} players={breakdownBy("player", BREAKDOWN_TOP)}
        teams={breakdownBy("team", BREAKDOWN_TOP)} sets={setBreakdown(BREAKDOWN_TOP)}
        {...gradedSplit()} noPrice={hl.noValue} gone={goneCount()}
      />

      {tiles.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-semibold">Highlights</h2>
          <ul className="grid grid-cols-2 gap-2">
            {tiles.map((t) => {
              const inner = (
                <>
                  <span className="tabular block text-[26px] leading-tight font-bold tracking-[-0.02em]">{t.count.toLocaleString("en-US")}</span>
                  <span className="block text-sm text-muted">{t.label}</span>
                </>
              );
              return (
                <li key={t.label}>
                  {t.href ? (
                    <Link href={t.href} className="flex min-h-11 flex-col justify-center tile p-3.5">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-11 flex-col justify-center tile p-3.5">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {top.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-semibold">Most valuable</h2>
          <div className="flex flex-col gap-2">
            {top.map((item) => <ItemRow key={item.id} item={item} />)}
          </div>
          <Link href="/items?sort=value_desc" className={linkClass}>See all by value</Link>
        </Card>
      ) : null}

      {showDecades ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-semibold">By decade</h2>
          <DecadeBars decades={decades} />
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <h2 className="text-[17px] font-semibold">Recently added</h2>
        <div className="flex flex-col gap-2">
          {recent.map((item) => <ItemRow key={item.id} item={item} />)}
        </div>
        <Link href="/items" className={linkClass}>See everything</Link>
      </Card>
    </div>
  );
}
