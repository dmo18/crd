import Link from "next/link";
import { ValueChart } from "@/components/dashboard/ValueChart";
import { DecadeBars } from "@/components/dashboard/DecadeBars";
import { Breakdowns } from "@/components/dashboard/Breakdowns";
import { ItemRow } from "@/components/items/ItemRow";
import { Card, EmptyState, LinkButton, Notice, PageHeader, ROW_CLASS, SectionTitle } from "@/components/ui";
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
        <PageHeader title="Your collection" />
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
      <h1 className="pt-1 text-sm font-semibold tracking-wide text-muted uppercase">Your collection</h1>

      <Card className="flex flex-col gap-3 border-accent/20 bg-gradient-to-b from-accent-soft/60 to-surface p-5">
        <h2 className="text-sm font-semibold text-muted">Collection value</h2>
        <p className="tabular text-4xl leading-none font-bold tracking-tight break-words">{formatCents(totals.totalValueCents)}</p>
        <p className="text-sm text-muted">
          {plural(totals.itemCount, "item", "items")} · {plural(totals.unitCount, "card and product", "cards and products")}
        </p>
        {split.guideCents > 0 ? (
          <dl className={`grid gap-px overflow-hidden rounded-control bg-border/60 shadow-recessed ${split.otherCents > 0 ? "grid-cols-3" : "grid-cols-2"}`}>
            <div className="bg-surface-2 p-2.5">
              <dt className="text-xs text-muted">Your own values</dt>
              <dd className="tabular text-sm font-semibold">{formatCents(split.ownCents)}</dd>
            </div>
            <div className="bg-surface-2 p-2.5">
              <dt className="text-xs text-muted">Price guide (rough)</dt>
              <dd className="tabular text-sm font-semibold">{formatCents(split.guideCents)}</dd>
            </div>
            {split.otherCents > 0 ? (
              <div className="bg-surface-2 p-2.5">
                <dt className="text-xs text-muted">Other estimates</dt>
                <dd className="tabular text-sm font-semibold">{formatCents(split.otherCents)}</dd>
              </div>
            ) : null}
          </dl>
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
        <Notice tone="accent">
          <Link href="/review" className="flex min-h-11 items-center font-semibold">
            {plural(hl.needsReview, "item needs", "items need")} a quick look
          </Link>
        </Notice>
      ) : null}

      <Card className="flex flex-col gap-2">
        <SectionTitle>Value over time</SectionTitle>
        <ValueChart snapshots={snapshots} />
      </Card>

      <Card className="flex flex-col gap-2">
        <SectionTitle>What you have</SectionTitle>
        <ul className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
          {KIND_ROWS.map(({ kind, label }) => {
            const k = kinds.find((x) => x.kind === kind);
            return (
              <li key={kind}>
                <Link href={`/items?kind=${kind}`} className={`${ROW_CLASS} h-full justify-between min-[400px]:flex-col min-[400px]:items-start min-[400px]:justify-start min-[400px]:gap-1`}>
                  <span className="min-w-0">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm text-muted">{plural(k?.units ?? 0, "unit", "units")}</span>
                  </span>
                  <span className="tabular font-semibold">{formatCents(k?.valueCents ?? 0)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>

      <Breakdowns
        sports={breakdownBy("sport", 20)} players={breakdownBy("player", BREAKDOWN_TOP)}
        teams={breakdownBy("team", BREAKDOWN_TOP)} sets={setBreakdown(BREAKDOWN_TOP)}
        {...gradedSplit()} noPrice={hl.noValue} gone={goneCount()}
      />

      {tiles.length > 0 ? (
        <Card className="flex flex-col gap-2">
          <SectionTitle>Highlights</SectionTitle>
          <ul className="grid grid-cols-2 gap-2">
            {tiles.map((t) => {
              const inner = (
                <>
                  <span className="tabular block text-2xl font-bold">{t.count.toLocaleString("en-US")}</span>
                  <span className="block text-sm text-muted">{t.label}</span>
                </>
              );
              return (
                <li key={t.label}>
                  {t.href ? (
                    <Link href={t.href} className="flex min-h-11 flex-col justify-center rounded-control bg-surface-2 p-3 shadow-recessed transition-colors hover:bg-surface-hover">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-11 flex-col justify-center rounded-control bg-surface-2 p-3 shadow-recessed">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {top.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <SectionTitle action={<LinkButton href="/items?sort=value_desc" variant="ghost" className="-mr-2 px-2.5 text-sm">See all by value</LinkButton>}>Most valuable</SectionTitle>
          <div className="flex flex-col gap-2">
            {top.map((item) => <ItemRow key={item.id} item={item} />)}
          </div>
        </Card>
      ) : null}

      {showDecades ? (
        <Card className="flex flex-col gap-3">
          <SectionTitle>By decade</SectionTitle>
          <DecadeBars decades={decades} />
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <SectionTitle action={<LinkButton href="/items" variant="ghost" className="-mr-2 px-2.5 text-sm">See everything</LinkButton>}>Recently added</SectionTitle>
        <div className="flex flex-col gap-2">
          {recent.map((item) => <ItemRow key={item.id} item={item} />)}
        </div>
      </Card>
    </div>
  );
}
