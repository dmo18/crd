import { ValueChart } from "@/components/dashboard/ValueChart";
import { DecadeBars } from "@/components/dashboard/DecadeBars";
import { Breakdowns } from "@/components/dashboard/Breakdowns";
import { ItemRow } from "@/components/items/ItemRow";
import { Card, EmptyState, LinkButton, NavRow, Notice, PageHeader, RowGroup, SectionTitle, StatTile } from "@/components/ui";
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

  const units = plural(totals.unitCount, "card and product", "cards and products");
  const stats = split.guideCents > 0
    ? [
        { label: "Your values", value: formatCents(split.ownCents) },
        { label: "Price guide", value: formatCents(split.guideCents) },
        split.otherCents > 0
          ? { label: "Other", value: formatCents(split.otherCents) }
          : { label: "Items", value: totals.itemCount.toLocaleString("en-US") },
      ]
    : [
        { label: "Items", value: totals.itemCount.toLocaleString("en-US") },
        { label: "Units", value: totals.unitCount.toLocaleString("en-US") },
        { label: "Your values", value: formatCents(split.ownCents) },
      ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Your collection" />

      <Card className="flex flex-col gap-1 p-4">
        <h2 className="text-xs font-semibold text-muted">Collection value</h2>
        <p className="tabular text-[1.875rem] leading-tight font-bold tracking-[-0.02em] break-words">{formatCents(totals.totalValueCents)}</p>
        <p className="truncate text-[0.8125rem] text-muted">
          {plural(totals.itemCount, "item", "items")} <span aria-hidden="true">&middot;</span> {units}
        </p>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {stats.map((t) => <StatTile key={t.label} label={t.label} value={t.value} />)}
        </div>
        {mode === "sample" ? <div className="mt-2.5"><Notice tone="warn">These are sample cards for trying the app.</Notice></div> : null}
      </Card>

      {hl.needsReview > 0 || (mode === "free" && hl.noValue > 0) ? (
        <RowGroup title="To do">
          {hl.needsReview > 0 ? (
            <NavRow href="/review" feature="review" title="Needs a quick look" subtitle="Things the reader was not sure of" count={hl.needsReview.toLocaleString("en-US")} countLabel={hl.needsReview === 1 ? "item" : "items"} />
          ) : null}
          {mode === "free" && hl.noValue > 0 ? (
            <NavRow href="/items?value=none&sort=newest" feature="values" title="Needs a value" subtitle="Tap to see them" count={hl.noValue.toLocaleString("en-US")} countLabel={hl.noValue === 1 ? "item" : "items"} />
          ) : null}
        </RowGroup>
      ) : null}

      <section className="flex flex-col gap-2">
        <SectionTitle>Value over time</SectionTitle>
        <Card>
          <ValueChart snapshots={snapshots} />
        </Card>
      </section>

      <RowGroup title="What you have">
        {KIND_ROWS.map(({ kind, label }) => {
          const k = kinds.find((x) => x.kind === kind);
          return (
            <NavRow key={kind} href={`/items?kind=${kind}`} title={label} subtitle={plural(k?.units ?? 0, "unit", "units")} detail={formatCents(k?.valueCents ?? 0)} />
          );
        })}
      </RowGroup>

      <Breakdowns
        sports={breakdownBy("sport", 20)} players={breakdownBy("player", BREAKDOWN_TOP)}
        teams={breakdownBy("team", BREAKDOWN_TOP)} sets={setBreakdown(BREAKDOWN_TOP)}
        {...gradedSplit()} noPrice={hl.noValue} gone={goneCount()}
      />

      {tiles.length > 0 ? (
        <section className="flex flex-col gap-2">
          <SectionTitle>Highlights</SectionTitle>
          <Card className="grid grid-cols-2 gap-2 p-3">
            {tiles.map((t) => <StatTile key={t.label} label={t.label} value={t.count.toLocaleString("en-US")} href={t.href ?? undefined} />)}
          </Card>
        </section>
      ) : null}

      {top.length > 0 ? (
        <RowGroup title="Most valuable" action={<LinkButton href="/items?sort=value_desc" variant="ghost" className="-mr-2 px-2.5 text-[0.8125rem]">See all by value</LinkButton>}>
          {top.map((item) => <ItemRow key={item.id} item={item} />)}
        </RowGroup>
      ) : null}

      {showDecades ? (
        <section className="flex flex-col gap-2">
          <SectionTitle>By decade</SectionTitle>
          <Card>
            <DecadeBars decades={decades} />
          </Card>
        </section>
      ) : null}

      <RowGroup title="Recently added" action={<LinkButton href="/items" variant="ghost" className="-mr-2 px-2.5 text-[0.8125rem]">See everything</LinkButton>}>
        {recent.map((item) => <ItemRow key={item.id} item={item} />)}
      </RowGroup>
    </div>
  );
}
