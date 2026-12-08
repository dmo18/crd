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
 * Years in running text, birth lines and licensor lines are no sign. When
 * signs name different years the strongest gives the year (YEAR_ORDER) and
 * the year is unsure; a printed sign naming another year also holds the
 * card. A year the card's limits cannot fit leaves the year blank.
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

/**
 * Which sign gives the year when signs disagree (D12), strongest first. The
 * holder label and the front print the card's year with the maker on
 * purpose; the copyright line is where every maker prints a year, turned by
 * its convention. A back set line comes last: a copyright line read without
 * its mark looks the same ('1990 THE UPPER DECK CO' on 1991 Upper Deck,
 * '1991 LEAF, INC' on 1992 Donruss, both the year before the card), so it
 * backs a year and gives one only when nothing else names one. A weaker
 * sign that names another year never wins: it makes the year unsure
 * (decide(): a printed sign naming another year also holds the card), and
 * a year the card's limits cannot fit is left blank.
 */
const YEAR_ORDER = ["holder_label", "front_set_year", "copyright_card_year", "copyright_year_unsure", "back_logo_short_year", "stat_season_plus_one", "back_set_line_year"] as const;

export function decideYear(f: YearFacts): YearDecision {
  const obs: Observation[] = [];
  const add = (year: number, kind: (typeof YEAR_ORDER)[number], place: string) => obs.push(observe("year", String(year), kind, place));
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
  // A convention holds for the maker's regular sets, whose stat table ends
  // before the card's year. A table that reaches the year the convention
  // gives shows a card it does not hold for (a set made after the season):
  // the copyright then stays a range, as for a maker without an entry.
  const rule = f.notice ? convention(f.notice, f.brand, seasonCard) : undefined;
  const entry = rule && !(f.stats && f.stats.lastSeason >= f.notice!.year + rule.offset) ? rule : undefined;
  // A card is copyrighted in its year or the year before; a season set in
  // either year of its season or the year before. A front year is held to
  // its own form: a plain year on the front is of a single year set.
  const seasonRange = f.front ? f.front.season : seasonCard;
  const fits = c == null ? [] : seasonRange ? [c - 1, c, c + 1] : [c, c + 1];
  if (f.notice && entry) add(f.notice.year + entry.offset, "copyright_card_year", f.notice.place);
  else if (f.notice && c != null) {
    // Without a convention the copyright is a range: the year the front, the
    // logo year or the stat table names inside it, else the year read. A
    // back set line never picks inside it (see YEAR_ORDER).
    const named = obs.find((o) => o.kind !== "back_set_line_year" && fits.includes(Number(o.value)));
    add(named ? Number(named.value) : c, "copyright_year_unsure", f.notice.place);
  }
  const strongest = YEAR_ORDER.map((k) => obs.find((o) => o.kind === k)).find((o) => o !== undefined);
  const d = decide(obs, "year", strongest?.value ?? null);
  const y = d.value == null ? null : Number(d.value);
  // Physical limits: a stat table never runs past the card's year nor past
  // its copyright year, and a copyright is of the card's year or the year
  // before (a season set: either year of its season, or the year before).
  // A front year and a convention's year that differ are two printed signs
  // that disagree: the front's year stays, unsure, and the card is held.
  let conflict = false;
  if (y != null && f.stats && (f.stats.lastSeason > y || (c != null && f.stats.lastSeason > c))) conflict = true;
  if (y != null && c != null && !fits.includes(y)) conflict = true;
  const fromStats = y != null && obs.every((o) => o.kind === "stat_season_plus_one" || o.value !== d.value);
  if (conflict) {
    // A holder label prints the year plainly: it stays, unsure.
    if (f.label) return { value: String(f.label.year), sure: false, conflict: true, groups: 1, observations: obs, fromStats: false };
    return { value: null, sure: false, conflict: true, groups: 0, observations: obs, fromStats: false };
  }
  return { ...d, observations: obs, fromStats };
}
