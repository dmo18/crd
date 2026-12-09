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
      className="flex min-h-11 items-center gap-3 rounded-card border border-border/70 bg-surface p-3 shadow-control transition-[background-color,border-color,box-shadow] hover:border-border-strong/50 hover:bg-surface-hover active:bg-surface-2 active:shadow-recessed"
    >
      {item.thumb ? (
        // Plain img: photos come from our own /api/images route, already resized.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/images/${item.thumb}`} alt={`Photo of ${item.title}`} className="size-16 shrink-0 rounded-thumb bg-surface-2 object-contain shadow-recessed" />
      ) : (
        <div aria-hidden="true" className="size-16 shrink-0 rounded-thumb bg-surface-2 shadow-recessed" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="leading-snug font-semibold break-words">{item.title}</p>
        <ItemBadges item={item} />
        <p className="text-sm text-muted tabular">
          {confidenceLabel(item.confidence)} <span aria-hidden="true">&middot;</span> {valueText(item)}
        </p>
      </div>
    </Link>
  );
}
