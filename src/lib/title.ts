import type { Item } from "@/db/schema";

type TitleFields = Partial<Pick<Item,
  "kind" | "year" | "yearEnd" | "brand" | "setName" | "cardNumber" | "player" | "variation" | "productType" | "sport" | "estCount" | "description"
>>;

const PRODUCT_LABELS: Record<string, string> = {
  pack: "pack", rack_pack: "rack pack", cello_pack: "cello pack", blister: "blister pack",
  box: "box", case: "case", factory_set: "factory set", other: "sealed product",
};

/** Sports whose cards are named by the season ("1993-94 Fleer"); the year stored is its first year. */
const SEASON_SPORTS = new Set(["basketball", "hockey"]);

/** The year as collectors write it: "1993-94" for a basketball or hockey card, else "1993". */
export function cardYear(year: number | null | undefined, sport: string | null | undefined, kind: string | null | undefined = "card"): string | null {
  if (!year) return null;
  if (kind !== "bulk" && sport && SEASON_SPORTS.has(sport)) return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
  return `${year}`;
}

/** Builds the display name for an item, e.g. "1989 Upper Deck #1 Ken Griffey Jr." */
export function buildTitle(f: TitleFields): string {
  const years = f.year ? (f.yearEnd && f.yearEnd !== f.year ? `${f.year}-${f.yearEnd}` : cardYear(f.year, f.sport, f.kind)) : null;
  // Skip the set name when it only repeats the brand.
  const brand = (f.brand ?? "").trim();
  const set = f.setName && f.setName.toLowerCase() !== brand.toLowerCase() ? f.setName : null;
  // A set name that already starts with the brand ("Upper Deck Exclusives") is not prefixed again.
  const setHasBrand = !!set && brand !== "" && (set.toLowerCase() === brand.toLowerCase() || set.toLowerCase().startsWith(`${brand.toLowerCase()} `));
  const base = [years, setHasBrand ? null : f.brand, set].filter(Boolean).join(" ");
  let title: string;
  if (f.kind === "sealed") {
    const product = PRODUCT_LABELS[f.productType ?? "other"] ?? "sealed product";
    title = [base, f.sport && f.sport !== "other" ? f.sport : null, product].filter(Boolean).join(" ");
  } else if (f.kind === "bulk") {
    const count = f.estCount ? `about ${f.estCount.toLocaleString("en-US")} cards` : null;
    title = ["Bulk lot", base || f.description?.slice(0, 60) || null, count].filter(Boolean).join(", ");
  } else {
    title = [base, f.cardNumber ? `#${f.cardNumber}` : null, f.player, f.variation ? `(${f.variation})` : null]
      .filter(Boolean).join(" ");
  }
  return title.trim() || f.description?.trim().slice(0, 60) || "Unidentified item";
}

/** Ends a sentence that may end with a name: "Ken Griffey Jr." gets no second period. */
export function endSentence(s: string): string {
  const t = s.trimEnd();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}
