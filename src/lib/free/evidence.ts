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
 * independent only when they come from two different groups.
 * `old_finder`: a field whose finder is not yet rebuilt (tasks 8 and 9 of the
 * plan) reports one observation per independent place it counted; each of
 * those places stands for its own group until then.
 */
export type Group = "front_print" | "back_heading" | "back_body" | "copyright" | "logo" | "player_table" | "old_finder";

/** printed: read on the card. guess: inferred from print (stat season plus one). table: the bundled player table. */
export type How = "printed" | "guess" | "table";

/**
 * Every kind of observation, with the printing convention (or two unrelated
 * example cards) that makes it a sign. A kind without one may not exist
 * (evidence.test.ts checks this list).
 */
export const OBSERVATION_KINDS = {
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
  old_sign: {
    group: "old_finder",
    how: "printed",
    convention:
      "A field whose finder is rebuilt in tasks 8 and 9: one observation per independent place the present finder counted (1990 Topps: the front logo and the copyright maker; 1993 Fleer Ultra: the number read twice in its corner).",
  },
  old_guess: {
    group: "old_finder",
    how: "guess",
    convention: "The present year finder's only sign is the stat table's last season plus one (1992 Donruss: stats through 1991): a guess, never sure alone (D12).",
  },
} as const satisfies Record<string, { group: Group; how: How; convention: string }>;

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

function groupOf(o: Observation): string {
  const g = OBSERVATION_KINDS[o.kind].group;
  // Each independent place of an old finder stands for its own group (see Group).
  return g === "old_finder" ? `${g}:${o.place}` : g;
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
    let best: Observation[] | null = null;
    for (const list of byValue.values()) {
      const rank = (l: Observation[]) => groupsFor(l).size * 2 + (printed(l) ? 1 : 0);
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
