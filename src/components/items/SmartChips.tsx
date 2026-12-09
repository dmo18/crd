import Link from "next/link";
import { CHIP_CLASS } from "@/components/ui";
import { filterParams } from "@/components/manage/filter-url";
import type { InventoryFilters } from "@/lib/items/query";

type Chip = { label: string; key: "missing" | "flag" | "status"; value: string };
const CHIPS: Chip[] = [
  { label: "No player", key: "missing", value: "player" },
  { label: "No year", key: "missing", value: "year" },
  { label: "No value", key: "missing", value: "value" },
  { label: "No location", key: "missing", value: "location" },
  { label: "Possible duplicates", key: "flag", value: "duplicates" },
  { label: "Unsure reads", key: "flag", value: "lowConfidence" },
  { label: "Needs review", key: "status", value: "needs_review" },
  { label: "Sold and removed", key: "status", value: "gone" },
];

/** One row of quick filters. Tap one to turn it on, tap it again to turn it off. */
export function SmartChips({ filters, basePath }: { filters: InventoryFilters; basePath: string }) {
  return (
    <nav aria-label="Quick filters" className="-mx-4 pb-3">
      <ul className="flex gap-2 overflow-x-auto px-4 pt-0.5 pb-2">
        {CHIPS.map((c) => {
          const on = filters[c.key] === c.value;
          const qs = filterParams(filters, { [c.key]: on ? null : c.value }).toString();
          return (
            <li key={c.label} className="shrink-0">
              <Link
                href={qs ? `${basePath}?${qs}` : basePath}
                aria-current={on ? "true" : undefined}
                className={CHIP_CLASS}
              >
                {c.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
