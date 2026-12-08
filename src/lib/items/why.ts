import type { CatalogField, Item } from "@/db/schema";
import { fieldsToCheck, parseFirstSuggestion } from "@/lib/catalog/sources";
import type { CertainField, FieldCertainty, HoldReason, WhyCode } from "@/lib/recognition/types";
import { CARD_FIELD_LABELS } from "./labels";

/**
 * The reason a field is marked "Check this", in plain words (Task 11).
 *
 * This file is the only place that reads the reading's evidence for the
 * words. The reader gives `certainty`, its hold reasons, the fields where two
 * places disagreed and the fields the card did not give; `whyForRead` turns
 * them into one short code per unsure field, stored in the item's
 * firstSuggestion. When the reading rules report richer observations (year
 * seen once, brand not printed), only `whyForRead` needs to change.
 * Items made before this change have no codes and show the old generic text.
 */
export function whyForRead(input: {
  certainty: FieldCertainty;
  hold: readonly HoldReason[];
  /** Fields where two printed places disagreed. */
  conflicts: readonly string[];
  /** Filled fields the card itself did not give (key card list, Wikidata). */
  notRead: readonly CertainField[];
}): Partial<Record<CertainField, WhyCode>> {
  const out: Partial<Record<CertainField, WhyCode>> = {};
  for (const [field, level] of Object.entries(input.certainty) as [CertainField, "sure" | "unsure" | undefined][]) {
    if (level !== "unsure") continue;
    if (input.notRead.includes(field)) out[field] = "not_printed";
    // Only the field the card disagrees on: a year that disagrees holds the card, it says nothing about the name.
    else if (input.conflicts.includes(field)) out[field] = "differ";
    else if (field === "player" && input.hold.includes("name_one_side")) out[field] = "one_side";
    else if (field === "year" && input.hold.includes("year_outside_seasons")) out[field] = "outside_seasons";
    else out[field] = "once";
  }
  return out;
}

const PLURAL: Record<CatalogField, string> = {
  sport: "sports", year: "years", brand: "brands", setName: "sets", cardNumber: "card numbers", player: "names", team: "teams", variation: "versions",
};

/** One line, for example "Name read on one side only" or "Front and back show different years". */
export function reasonText(field: CatalogField, code: WhyCode): string {
  const label = field === "player" ? "Name" : CARD_FIELD_LABELS[field];
  switch (code) {
    case "one_side": return `${label} read on one side only`;
    case "once": return `${label} read once`;
    case "differ": return `Front and back show different ${PLURAL[field]}`;
    case "not_printed": return `${label} not printed where the reader could see it`;
    case "outside_seasons": return `${label} outside the seasons the player played`;
  }
}

export type CheckReason = { field: CatalogField; label: string; why: string | null };

/** The fields marked "Check this", each with its reason, or null when the item has none stored (older items). */
export function checkReasons(item: Pick<Item, CatalogField | "fieldSources" | "firstSuggestion">): CheckReason[] {
  const why = parseFirstSuggestion(item.firstSuggestion)?.why;
  return fieldsToCheck(item).map((field) => {
    const code = why?.[field];
    return { field, label: CARD_FIELD_LABELS[field], why: code ? reasonText(field, code) : null };
  });
}
