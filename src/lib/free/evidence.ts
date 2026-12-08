/**
 * Observations and the one decision rule (plan D1 to D4, the reading
 * rebuild). Finders only REPORT what they saw: an observation is a field, a
 * value, the group of the card it comes from, the place and the read pass.
 * One function, decide(), turns the observations of a field into its value
 * and a sure or unsure mark, by the same rule for every field. No finder may
 * mark anything sure: a new card can add an observation kind, never a
 * private path to "sure".
 */

/** The fields observations are made for. */
export type ObsField = "player" | "year" | "brand" | "setName" | "cardNumber" | "team" | "sport";

/** Player, year, brand and number: the four fields a card is filed on (D3, D4). */
export const KEY_FIELDS = ["player", "year", "brand", "cardNumber"] as const;
export type KeyField = (typeof KEY_FIELDS)[number];

/**
 * Where on the card (or beside it) a sign comes from (D2). Two signs are
 * independent only when they come from two different groups. Besides the
 * groups of D2 (front print, back heading, back body, copyright line, maker
 * logo word, player table) a few fields have places of their own that are
 * printed apart from all of these: a graded holder's label, the card
 * number's corner, the position word, a team name, league words.
 */
export type Group =
  | "front_print" | "back_heading" | "back_body" | "copyright" | "logo" | "player_table"
  | "holder_label" | "number_corner" | "position" | "team_name" | "league_words";

/**
 * printed: read on the card. guess: inferred from print (stat season plus
 * one). table: the bundled player table. confirm: a near miss ("JONRUSS",
 * "UTRA") that agrees with a value another sign gives and never proposes one.
 */
export type How = "printed" | "guess" | "table" | "confirm";

type Kind = { group: Group; how: How; convention: string };

/**
 * Every kind of observation, with the printing convention (or two unrelated
 * example cards) that makes it a sign. A kind without one may not exist
 * (evidence.test.ts checks this list).
 */
export const OBSERVATION_KINDS = {
  // ---- player (name.ts)
  front_name_line: {
    group: "front_print",
    how: "printed",
    convention:
      "The player's name is printed on the front of nearly every card, on its own line in the largest type of a name (1990 Topps Ken Griffey Jr., 1992 Donruss RAFAEL BELLIARD, 1993 Fleer Ultra MICHAEL JORDAN).",
  },
  front_glued_name: {
    group: "front_print",
    how: "printed",
    convention:
      "A name in large capitals is often read without its space (GREGHARRIS on a 1992 Donruss front, BOBMILACKI on a 1992 Donruss front, TIMHARDAWAY on a 1993 Fleer Ultra back). It is split only by words read elsewhere on the card or by the player table (D11).",
  },
  back_heading_name: {
    group: "back_heading",
    how: "printed",
    convention:
      "The back's heading names the player in large type at the top, often with middle names and one word a line (1992 Donruss RAFAEL / LEONIDAS / BELLIARD, 1992 Donruss ROBERT / MILACKI, 1991 Impel WILLIAM MERVIN MILLS).",
  },
  back_header_name: {
    group: "back_heading",
    how: "printed",
    convention:
      "Many backs print the name with the position as a header line (1990 Topps Ken Griffey, Jr. * OF; 1991 Upper Deck CAL RIPKEN, JR. SS).",
  },
  back_glued_name: {
    group: "back_heading",
    how: "printed",
    convention:
      "A back heading in large capitals read without its space (1993 Fleer Ultra MICHAELJORDAN and TIMHARDAWAY, Upper Deck hockey CAMATKINSON), split like a glued front name.",
  },
  back_body_name: {
    group: "back_body",
    how: "printed",
    convention:
      "The back's text calls the player by his surname or first name (1991 Impel: 'Mills became active with Indian affairs'; Topps football bios: 'Jones led the Bolles School').",
  },
  table_name: {
    group: "player_table",
    how: "table",
    convention:
      "The bundled player table (Chadwick register, Wikidata) lists the name in the card's sport and around its year: one sign that the name as read is a real player's (plan, The bundled player table).",
  },
  // ---- year (year.ts, D12)
  front_set_year: {
    group: "front_print",
    how: "printed",
    convention:
      "Many fronts print the set's year with the maker's name in one band or logo: 1992 Donruss 'DONRUSS 1992' along the top border, 1993-94 Fleer Ultra '93-94 FLEER' by the logo (a season set is named by its first year).",
  },
  back_set_line_year: {
    group: "logo",
    how: "printed",
    convention:
      "Modern backs print the set's own line with its year apart from the copyright: '2021 PANINI - PRIZM BASEBALL', '2022-23 ARTIFACTS' (Upper Deck hockey).",
  },
  copyright_card_year: {
    group: "copyright",
    how: "printed",
    convention:
      "The copyright year turned into the card year by the maker's own convention in year.ts COPYRIGHT_YEARS (1990 Topps: the same year; 1992 Donruss: '1991 LEAF, INC', the year before).",
  },
  copyright_year_unsure: {
    group: "copyright",
    how: "guess",
    convention:
      "A copyright year of a maker without a convention entry, or on a season set: a card is copyrighted in its year or the year before (1991 Impel '1991 Impel Marketing'; 2003-04 Topps '2004 THE TOPPS COMPANY'), so it only backs a year another sign gives.",
  },
  stat_season_plus_one: {
    group: "back_body",
    how: "guess",
    convention:
      "A card's stat table ends with the season before the card's year (1992 Donruss Milacki: 1991 Orioles; 1990 Topps Griffey: 89 MARINERS). A player who missed a season breaks it, so it is a guess, never sure alone (D12).",
  },
  back_logo_short_year: {
    group: "logo",
    how: "guess",
    convention:
      "A large short year in a logo on the back ('TOP PROSPECT '91', 1991 Upper Deck) names the set; it is easy to take from a jersey or picture, so it is a guess.",
  },
  holder_label: {
    group: "holder_label",
    how: "printed",
    convention:
      "A graded holder's label prints the card's year and maker plainly ('2003-04 UPPER DECK' on a PSA label, '1986 FLEER' on a BGS label), apart from the card's own print.",
  },
  // ---- brand and set (D13)
  front_maker: {
    group: "front_print",
    how: "printed",
    convention: "The maker's logo or name on the front (1990 Topps 'TOPPS' logo, 1992 Donruss 'DONRUSS' band, 1993-94 Fleer '93-94 FLEER').",
  },
  back_maker: {
    group: "logo",
    how: "printed",
    convention: "The maker's logo word or name on the back outside the copyright line (1993 Fleer Ultra back 'FLEER', 1991 Upper Deck back logo 'UPPER DECK').",
  },
  copyright_maker: {
    group: "copyright",
    how: "printed",
    convention:
      "The copyright line names the maker or its owner ('1990 THE TOPPS COMPANY'; '1991 LEAF, INC' on 1992 Donruss, Leaf, Inc. owning Donruss: the logo word or the front band picks Donruss or Leaf).",
  },
  front_maker_near_miss: {
    group: "front_print",
    how: "confirm",
    convention: "A logo word read with one or two letters wrong or lost ('UTRA' for ULTRA on 1993-94 Fleer Ultra, 'TPPS' for TOPPS) confirms what another sign gives (D13).",
  },
  back_maker_near_miss: {
    group: "logo",
    how: "confirm",
    convention: "A back logo word read with one or two letters wrong ('JONRUSS' and 'JOMRUSS' for DONRUSS on 1992 Donruss backs) confirms what another sign gives (D13).",
  },
  // ---- card number (D2's exception)
  corner_number: {
    group: "number_corner",
    how: "printed",
    convention:
      "The card number is printed alone in a corner of the back (1992 Donruss '107' top right, 1993-94 Fleer Ultra '30' top left, 1990 Topps '336'). Printed once: sure only when two read passes of different size read it the same (D2).",
  },
  back_number_marker: {
    group: "back_body",
    how: "printed",
    convention: "Makers mark the card number with 'No.' or '#' on a short line of the back ('No. SG-4' on 2021 Panini Prizm, '#336' on 1990 Topps).",
  },
  front_number_marker: {
    group: "front_print",
    how: "printed",
    convention: "Some fronts mark the card number with 'No.' or '#' on a short line ('#24' on 1991 Impel Olympic, 'No. 1' on 2003-04 Upper Deck inserts). A bare number on the front never counts.",
  },
  // ---- team (D13)
  front_team_line: {
    group: "front_print",
    how: "printed",
    convention: "Many fronts print the team nickname with the position on one line under the name ('BRAVES\u2022SHORTSTOP' and 'RED SOX\u2022PITCHER' on 1992 Donruss, 'MARINERS OF' style lines).",
  },
  back_team_line: {
    group: "back_heading",
    how: "printed",
    convention: "The back names the team on a short line of its own, near the heading ('CHICAGO BULLS' on 1993-94 Fleer Ultra, 'SEATTLE MARINERS' on 1990 Topps).",
  },
  stat_last_club: {
    group: "back_body",
    how: "printed",
    convention: "The stat table's latest season row names the player's club ('1991 Braves' on 1992 Donruss Belliard, '89 MARINERS' on 1990 Topps Griffey, '92-93 Chicago' on 1993-94 Fleer Ultra Jordan).",
  },
  // ---- sport
  sport_product: {
    group: "logo",
    how: "printed",
    convention: "Some makers and products are of one sport only ('NBA HOOPS', 'PRO CARDS' minor league baseball, 'PARKHURST' hockey).",
  },
  sport_position: {
    group: "position",
    how: "printed",
    convention: "The position word belongs to one sport ('SHORTSTOP' on 1992 Donruss, 'GUARD' on 1993-94 Fleer Ultra, 'QUARTERBACK' on 1991 Upper Deck football).",
  },
  sport_team: {
    group: "team_name",
    how: "printed",
    convention: "A team read for sure plays one sport ('ATLANTA BRAVES' on 1992 Donruss, 'CHICAGO BULLS' on 1993-94 Fleer Ultra).",
  },
  sport_league_words: {
    group: "league_words",
    how: "printed",
    convention: "League and players' union names outside running text ('MAJOR LEAGUE' on 1992 Donruss, 'NBA' on 1993-94 Fleer Ultra, 'NHLPA' on Upper Deck hockey).",
  },
  sport_stat_words: {
    group: "back_body",
    how: "printed",
    convention: "Stat table headers of one sport ('AB RBI SB' on 1992 Donruss, 'REB AST BLK' on 1993-94 Fleer Ultra).",
  },
  sport_player_table: {
    group: "player_table",
    how: "table",
    convention: "The bundled player table lists each player in one sport (Chadwick register baseball for 'RAFAEL BELLIARD', Wikidata NBA ids for 'MICHAEL JORDAN'): every row matching the name in the same sport.",
  },
} as const satisfies Record<string, Kind>;

export type ObservationKind = keyof typeof OBSERVATION_KINDS;

export type Observation = {
  field: ObsField;
  value: string;
  kind: ObservationKind;
  /** Where it was printed: a line of the card, "front name line", "corner"... Two reads of one place are one sign. */
  place: string;
  /** Which read pass saw it ("whole", "corner", "strip", "name", "table"). */
  pass: string;
};

export function observe(field: ObsField, value: string, kind: ObservationKind, place: string, pass = "whole"): Observation {
  return { field, value, kind, place, pass };
}

/** Values compared with case, accents, spaces and punctuation aside. */
export function valueKey(v: string): string {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function groupOf(o: Observation): Group {
  return OBSERVATION_KINDS[o.kind].group;
}

function howOf(o: Observation): How {
  return OBSERVATION_KINDS[o.kind].how;
}

export type Decision = {
  value: string | null;
  sure: boolean;
  /** Printed signs name different values: the field is unsure and the card is held (D2). */
  conflict: boolean;
  /** Independent groups that back the value. */
  groups: number;
};

/**
 * The decision rule (D2), the same for every field. The value is `shown`
 * when the caller's display rule names it (the name's form, D11), else the
 * value with the most independent groups, printed ones first. It is sure
 * when its signs come from two different groups, at least one of them
 * printed (a guess or the table may be the second sign, never the only
 * one), and no printed sign names another value. Two reads of the same
 * place are one sign. The card number is printed once (D2's exception): it
 * is sure when two read passes of different size read the same number in
 * the same place.
 */
export function decide(observations: readonly Observation[], field: ObsField, shown?: string | null): Decision {
  const obs = observations.filter((o) => o.field === field);
  if (obs.length === 0 && !shown) return { value: null, sure: false, conflict: false, groups: 0 };
  const byValue = new Map<string, Observation[]>();
  for (const o of obs) {
    const k = valueKey(o.value);
    byValue.set(k, [...(byValue.get(k) ?? []), o]);
  }
  const groupsFor = (list: Observation[]) => new Set(list.map(groupOf));
  const printed = (list: Observation[]) => list.some((o) => howOf(o) === "printed");
  let value: string | null = shown ?? null;
  if (value == null) {
    // A near miss never proposes a value: only values with another kind of sign are chosen.
    let best: Observation[] | null = null;
    const rank = (l: Observation[]) => groupsFor(l).size * 2 + (printed(l) ? 1 : 0);
    for (const list of byValue.values()) {
      if (list.every((o) => howOf(o) === "confirm")) continue;
      if (!best || rank(list) > rank(best)) best = list;
    }
    value = best?.[0]?.value ?? null;
  }
  if (value == null) return { value: null, sure: false, conflict: false, groups: 0 };
  const key = valueKey(value);
  const mine = byValue.get(key) ?? [];
  const conflict = obs.some((o) => valueKey(o.value) !== key && howOf(o) === "printed");
  const groups = groupsFor(mine);
  let sure = groups.size >= 2 && printed(mine);
  if (!sure && field === "cardNumber") {
    // Printed once: the same place read by two passes of different size.
    const places = new Map<string, Set<string>>();
    for (const o of mine.filter((m) => howOf(m) === "printed")) places.set(o.place, (places.get(o.place) ?? new Set()).add(o.pass));
    sure = [...places.values()].some((p) => p.size >= 2);
  }
  return { value, sure: sure && !conflict, conflict, groups: groups.size };
}

/**
 * The sure or unsure mark of every filled field, from its decision. This is
 * the one place a field is marked sure (D1): finders only report.
 */
export function certaintyOf(values: Partial<Record<ObsField, unknown>>, decisions: Partial<Record<ObsField, Decision>>): Certainty {
  const out: Certainty = {};
  for (const [f, v] of Object.entries(values) as [ObsField, unknown][]) {
    if (v == null || v === "") continue;
    const d = decisions[f];
    out[f] = d && d.sure && d.value != null && valueKey(d.value) === valueKey(String(v)) ? "sure" : "unsure";
  }
  return out;
}

export type Certainty = Partial<Record<ObsField, "sure" | "unsure">>;

/**
 * Confidence (D3), computed, not tuned: per key field 0 blank, 0.5 unsure,
 * 1 sure; 0.2 + 0.15 x the sum, plus 0.05 each for a sure team and a sure
 * sport. A card that may not file by itself is capped at 0.70, under the
 * review line (0.75).
 */
export const BASE_CONFIDENCE = 0.2;
export const PER_KEY_FIELD = 0.15;
export const PER_EXTRA_FIELD = 0.05;
export const HELD_CAP = 0.7;

export function confidenceOf(filled: Partial<Record<ObsField, boolean>>, certainty: Certainty, mayFile: boolean): number {
  let sum = 0;
  for (const f of KEY_FIELDS) if (filled[f]) sum += certainty[f] === "sure" ? 1 : 0.5;
  let c = BASE_CONFIDENCE + PER_KEY_FIELD * sum;
  if (filled.team && certainty.team === "sure") c += PER_EXTRA_FIELD;
  if (filled.sport && certainty.sport === "sure") c += PER_EXTRA_FIELD;
  c = Math.round(c * 100) / 100;
  return mayFile ? c : Math.min(c, HELD_CAP);
}

/**
 * A card files by itself only when (D4): player, year, brand and number are
 * each sure; the player's surname is printed on both sides the app read; and
 * no hold reason stands. (A possible duplicate is checked later, when the
 * item is saved.)
 */
export function mayFile(certainty: Certainty, surnameBothSides: boolean, holds: readonly string[]): boolean {
  return KEY_FIELDS.every((f) => certainty[f] === "sure") && surnameBothSides && holds.length === 0;
}
