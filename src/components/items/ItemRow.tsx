import Link from "next/link";
import { Badge } from "@/components/ui";
import { confidenceLabel, KIND_LABELS, RARITY_LABELS } from "@/lib/items/labels";
import { CHOOSE_VERSION_LINE } from "@/lib/items/value-line";
import { formatCents } from "@/lib/money";
import type { ItemSummary } from "@/lib/scans/view";

type BadgeInfo = {
  status: ItemSummary["status"];
  isRookie: boolean;
  rarityTier: ItemSummary["rarityTier"];
  kind: ItemSummary["kind"];
};

/** The small tags shown next to an item, shared by lists and the item page. */
export function ItemBadges({ item }: { item: BadgeInfo }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {item.status === "needs_review" ? <Badge tone="warn">Needs review</Badge> : null}
      {item.status === "sold" ? <Badge tone="neutral">Sold</Badge> : null}
      {item.status === "removed" ? <Badge tone="neutral">Removed</Badge> : null}
      {item.isRookie ? <Badge tone="gold">Rookie</Badge> : null}
      {item.rarityTier === "key" || item.rarityTier === "grail" ? <Badge tone="gold">{RARITY_LABELS[item.rarityTier]}</Badge> : null}
      {item.kind !== "card" ? <Badge tone="accent">{KIND_LABELS[item.kind]}</Badge> : null}
    </div>
  );
}

export function valueText(item: ItemSummary): string {
  // A sold card shows what it sold for, not what it was worth (review 7).
  if (item.status === "sold") return item.soldPriceCents != null ? `Sold for ${formatCents(item.soldPriceCents)}` : "Sold, no price written down";
  if (item.waitingForVersion) return CHOOSE_VERSION_LINE;
  if (item.ownersValue && item.valueCents != null) return `Your value ${formatCents(item.valueCents)}`;
  if (item.lowCents != null && item.highCents != null && item.lowCents !== item.highCents) {
    return `${formatCents(item.lowCents)} to ${formatCents(item.highCents)}`;
  }
  return item.valueCents != null ? `Est. ${formatCents(item.valueCents)}` : "No value yet";
}

export function ItemRow({ item }: { item: ItemSummary }) {
  return (
    <Link
      href={`/items/${item.id}`}
      className="group flex min-h-11 items-center gap-3 rounded-xl border border-hairline bg-surface p-2.5 pr-3 shadow-xs hover:bg-surface-2"
    >
      {item.thumb ? (
        // Plain img: photos come from our own /api/images route, already resized.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/images/${item.thumb}`} alt={`Photo of ${item.title}`} className="h-[4.5rem] w-14 shrink-0 rounded-lg bg-surface-2 shadow-inset object-contain" />
      ) : (
        <div aria-hidden="true" className="grid h-[4.5rem] w-14 shrink-0 place-items-center rounded-lg bg-surface-2 text-subtle shadow-inset">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="12" cy="10" r="2.5" /><path d="M8.5 17c.8-1.8 2-2.6 3.5-2.6s2.7.8 3.5 2.6" /></svg>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[15px] leading-snug font-semibold break-words">{item.title}</p>
        <ItemBadges item={item} />
        <p className="text-[13px] text-muted">
          <span className="tabular font-semibold text-text">{valueText(item)}</span> <span aria-hidden="true">&middot;</span> {confidenceLabel(item.confidence)}
        </p>
      </div>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-subtle group-hover:text-muted"><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  );
}
