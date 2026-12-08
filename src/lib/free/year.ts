/**
 * The card's year (plan D12), decided by the one rule of evidence.ts. The
 * finders in parse.ts only say where they read a year; this file turns what
 * they read into observations and leaves the value and the sure mark to
 * decide(). Signs:
 * - a year printed with the maker on the front ("DONRUSS 1992", "'93-94
 *   FLEER": a season set is named by its first year), or on the back's own
 *   set line ("2021 PANINI - PRIZM BASEBALL");
 * - the copyright year, turned into the card year by the maker's convention
 *   (COPYRIGHT_YEARS). Without an entry it is one unsure sign: a card is
 *   copyrighted in its year or the year before;
 * - the stat table's last season plus one: a guess, never the only sign;
 * - a graded holder's label.
 * Years in running text, birth lines and licensor lines are no sign. A
 * printed year the other signs cannot fit leaves the year blank and holds
 * the card.
 */
import { decide, observe, type Decision, type Observation } from "./evidence";

export type YearFacts = {
  /** A year printed with the maker's name on a front row; `season`: read as a season over two years. */
  front: { year: number; season: boolean; place: string } | null;
  /** The copyright notice that counts (the maker's line first, the latest year), with the maker keys read on its line. */
  notice: { year: number; makers: string[]; place: string } | null;
  /** The stat table: its last season (the first year of a two year season) and its year guess (last season plus one). */
  stats: { lastSeason: number; twoYear: boolean; year: number; place: string } | null;
  /** Years on the back's own set lines. */
  setLines: { year: number; place: string }[];
  /** A large short year in a logo on the back ("'91"). */
  logoShortYear: number | null;
  /** A graded holder's label year. */
  label: { year: number; place: string } | null;
  /** The brand the card's maker words name, to choose within a maker family ("LEAF, INC": Donruss or Leaf). */
  brand: string | null;
};

/**
 * Copyright year to card year, per maker and span of copyright years (D12).
 * Only for single year sets unless `seasons` says the maker's season sets
 * follow it too: a season set (basketball, hockey) may print either year of
 * the season (2003-04 Topps says 2004), so there the copyright stays an
 * unsure sign.
 * `makers` are the maker keys of parse.ts BRANDS read on the copyright line;
 * `brand`, when set, is the brand the card's logo or band must name.
 */
export const COPYRIGHT_YEARS: { makers: string[]; brand?: string; from: number; to: number; offset: number; seasons?: boolean; convention: string }[] = [
  {
    makers: ["topps"],
    from: 1980,
    to: 2005,
    offset: 0,
    convention: "Topps prints the card's own year: 1990 Topps Ken Griffey Jr. '1990 THE TOPPS COMPANY', 1985 Topps Jim Haslett '1985 TOPPS CHEWING GUM'.",
  },
  {
    makers: ["fleer"],
    from: 1981,
    to: 1994,
    offset: 0,
    seasons: true,
    convention:
      "Fleer prints the card's own year, on season sets the season's first: 1989 Fleer Bill Ripken '1989 FLEER CORP.', 1986-87 Fleer Michael Jordan '1986 FLEER CORP.', 1993-94 Fleer Ultra Tim Hardaway '1993 FLEER CORP.'.",
  },
  {
    // A licensor's line, not the card's year: Leaf, Inc. owned Donruss and
    // printed the Donruss sets of a year in the year before.
    makers: ["leafinc"],
    brand: "Donruss",
    from: 1991,
    to: 1991,
    offset: 1,
    convention: "1992 Donruss backs say '1991 LEAF, INC' (Rafael Belliard #107, Bob Milacki #101): the card year is the copyright year plus one.",
  },
];

function convention(notice: NonNullable<YearFacts["notice"]>, brand: string | null, seasonCard: boolean) {
  return COPYRIGHT_YEARS.find((c) => notice.makers.some((m) => c.makers.includes(m)) && (!c.brand || c.brand === brand) && notice.year >= c.from && notice.year <= c.to && (!seasonCard || c.seasons));
}

export type YearDecision = Decision & { observations: Observation[]; fromStats: boolean };

export function decideYear(f: YearFacts): YearDecision {
  const obs: Observation[] = [];
  const add = (year: number, kind: Parameters<typeof observe>[2], place: string) => obs.push(observe("year", String(year), kind, place));
  const seasonCard = Boolean(f.front?.season || f.stats?.twoYear);
  if (f.front) add(f.front.year, "front_set_year", f.front.place);
  for (const s of f.setLines) add(s.year, "back_set_line_year", s.place);
  if (f.label) add(f.label.year, "holder_label", f.label.place);
  if (f.stats) add(f.stats.year, "stat_season_plus_one", f.stats.place);
  const c = f.notice?.year ?? null;
  // A large short year in a logo on the back, one year after the copyright:
  // sets are made the year before they are named for (1991 Upper Deck
  // 'TOP PROSPECT '91' with '1990 THE UPPER DECK CO').
  if (c != null && f.logoShortYear === c + 1) add(c + 1, "back_logo_short_year", "back logo");
  const entry = f.notice ? convention(f.notice, f.brand, seasonCard) : undefined;
  if (f.notice && entry) add(f.notice.year + entry.offset, "copyright_card_year", f.notice.place);
  else if (f.notice && c != null) {
    // A card is copyrighted in its year or the year before; a season set in
    // either year of its season. The candidate another sign names, else the year read.
    const fits = seasonCard ? [c - 1, c] : [c, c + 1];
    const named = obs.find((o) => fits.includes(Number(o.value)));
    add(named ? Number(named.value) : c, "copyright_year_unsure", f.notice.place);
  }
  const d = decide(obs, "year");
  const y = d.value == null ? null : Number(d.value);
  // Physical limits: a stat table never runs past the card's year nor past
  // its copyright year, and a copyright is of the card's year, the year
  // before, or the second year of its season.
  let conflict = d.conflict;
  if (y != null && f.stats && (f.stats.lastSeason > y || (c != null && f.stats.lastSeason > c))) conflict = true;
  if (y != null && c != null && !entry && (y < c - 1 || y > c + 1)) conflict = true;
  if (y != null && c != null && entry && y !== c + entry.offset) conflict = true;
  const fromStats = y != null && obs.every((o) => o.kind === "stat_season_plus_one" || o.value !== d.value);
  if (conflict) {
    // A holder label prints the year plainly: it stays, unsure.
    if (f.label) return { value: String(f.label.year), sure: false, conflict: true, groups: 1, observations: obs, fromStats: false };
    return { value: null, sure: false, conflict: true, groups: 0, observations: obs, fromStats: false };
  }
  return { ...d, observations: obs, fromStats };
}
