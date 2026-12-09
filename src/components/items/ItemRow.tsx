import Link from "next/link";
import { Chevron } from "@/components/icons";
import { Badge, ROW_CLASS, cx } from "@/components/ui";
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
export function ItemBadges({ item, inline }: { item: BadgeInfo; inline?: boolean }) {
  return (
    <div className={inline ? "flex shrink-0 gap-1 empty:hidden" : "flex flex-wrap gap-1.5"}>
      {item.status === "needs_review" ? <Badge tone="warn">Needs review</Badge> : null}
      {item.status === "sold" ? <Badge tone="neutral">Sold</Badge> : null}
      {item.status === "removed" ? <Badge tone="neutral">Removed</Badge> : null}
      {item.isRookie ? <Badge tone="gold">Rookie</Badge> : null}
      {item.rarityTier === "key" || item.rarityTier === "grail" ? <Badge tone="gold">{RARITY_LABELS[item.rarityTier]}</Badge> : null}
      {item.kind !== "card" ? <Badge tone="neutral">{KIND_LABELS[item.kind]}</Badge> : null}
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

/** One item in a list: photo, title on one line, tags and value on the next, chevron. */
export function ItemRow({ item }: { item: ItemSummary }) {
  return (
    <Link href={`/items/${item.id}`} className={cx(ROW_CLASS, "py-1.5 pl-2")}>
      {item.thumb ? (
        // Plain img: photos come from our own /api/images route, already resized.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/images/${item.thumb}`} alt={`Photo of ${item.title}`} className="h-12 w-10 shrink-0 rounded-thumb bg-surface-2 object-contain shadow-recessed" />
      ) : (
        <div aria-hidden="true" className="h-12 w-10 shrink-0 rounded-thumb bg-surface-2 shadow-recessed" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="line-clamp-2 text-[0.96875rem] leading-snug font-medium break-words">{item.title}</p>
        <div className="flex min-w-0 items-center gap-1.5">
          <ItemBadges item={item} inline />
          <p className="tabular min-w-0 truncate text-[0.78125rem] text-muted">
            {valueText(item)} <span aria-hidden="true">&middot;</span> {confidenceLabel(item.confidence)}
          </p>
        </div>
      </div>
      <Chevron />
    </Link>
  );
}
