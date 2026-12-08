/**
 * The player's name (plan D11, task 7 of the reading rebuild). The finders in
 * parse.ts only report what they read: name lines on the front, the back's
 * heading (stacked one word lines already joined in reading order), names in
 * large type on the back, single words in capitals (a name read without its
 * space), and the back's other lines. This file decides, by one rule for
 * every card:
 * - a printed name is a row of words; none is ever dropped to make a name;
 * - the name shown is the front's form; the back heading confirms it when the
 *   front's words are found in the heading in the same order and the last
 *   word is the same;
 * - a name without its space is split only by words read elsewhere on the
 *   card or by the player table;
 * - a back heading with middle names and no front name is shown as first and
 *   last word only when exactly one table row has that surname and those
 *   given names, else whole as read, unsure;
 * - a different first name on the two sides with the same surname (BOB,
 *   ROBERT): the front's form, agreed when the table lists both for one
 *   player, else the surname is agreed and the name unsure;
 * - sure or unsure comes from decide() (evidence.ts) on the observations.
 */
import { decide, observe, type Observation, type ObservationKind } from "./evidence";
import { GIVEN_NAMES } from "./given-names";
import { complete, confirm, foldWord, matchName, type MatchOptions, type PlayerSport } from "./players";

/** A name as read on one line (or stacked lines joined), title cased. */
export type NameRead = {
  words: string[];
  suffix: string | null;
  /** The line(s) it was read on, as parse.ts names them. */
  place: string;
  h: number;
  conf: number;
  /** The name header pattern with a position ("Ken Griffey, Jr. * OF"). */
  header: boolean;
  /** Back: type clearly larger than the back's usual line. */
  large: boolean;
  /** The line ends in a cut off suffix ("KEN GRIFFEY, J"). */
  cut?: boolean;
};

/** One word in capitals alone on its line: maybe a name read without its space, or the end of one. */
export type GluedRead = { word: string; place: string; h: number; conf: number; large: boolean };

export type NameSigns = {
  /** Front name lines, the most likely name first. */
  front: NameRead[];
  frontGlued: GluedRead[];
  /** Back heading names, tallest first. */
  heads: NameRead[];
  /** Back names in large type anywhere on the back. */
  banners: NameRead[];
  backGlued: GluedRead[];
  /** Every word read on the card in plain capitals, with its line. */
  words: { word: string; place: string }[];
  /** The back's lines (for the back's text naming the player). */
  body: { raw: string; place: string }[];
  /** Every line read (the first name check). */
  text: string[];
  /** Whether words make a name (parse.ts looksLikeName). */
  nameLike: (words: string[]) => boolean;
};

export type NameContext = { sport: string | null; year: number | null };

export type NameDecision = {
  player: string | null;
  /** The name as each side that agrees writes it, the chosen form first. */
  names: string[];
  /** Front and back give the same surname. */
  agree: boolean;
  sure: boolean;
  conflict: boolean;
  observations: Observation[];
  /** The lines the decision used. */
  places: Set<string>;
};

const TABLE_SPORTS = new Set<string>(["baseball", "basketball", "hockey", "football"]);
/** A first name and a surname each have at least this many letters when split out of a glued word. */
const MIN_PART = 2;
/** A word read elsewhere splits a glued name alone only with at least this many letters (shorter ones end words by chance: SON, RAY). */
const SPLIT_WORD = 3;
/** The end of a name read alone ("DAWAY" of HARDAWAY) has at least this many letters. */
const NAME_TAIL = 5;
/** A name read without its space keeps at most this many misread letters of its first name ("NMHARDAWAY"). */
const BANNER_PREFIX = 3;

export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export function titleWord(w: string): string {
  if (/^(?:[A-Za-z]\.)+$/.test(w)) return w.toUpperCase();
  return w
    .split("-")
    .map((part) =>
      part
        .split("'")
        .map((p) => {
          const low = p.toLowerCase();
          if (!low) return low;
          if (/^mc[a-z]{2,}/.test(low)) return `Mc${low[2].toUpperCase()}${low.slice(3)}`;
          return low[0].toUpperCase() + low.slice(1);
        })
        .join("'"),
    )
    .join("-");
}

const key = (w: string) => foldWord(w);
const surnameOf = (n: NameRead) => key(n.words[n.words.length - 1] ?? "");

function display(words: string[], suffix: string | null): string {
  return [...words, ...(suffix ? [suffix] : [])].join(" ");
}

function tableOptions(ctx: NameContext, suffix: string | null): MatchOptions {
  return { sport: ctx.sport && TABLE_SPORTS.has(ctx.sport) ? (ctx.sport as PlayerSport) : null, year: ctx.year, suffix: suffix ?? "" };
}

/**
 * A word in capitals read without its space split into a first name and a
 * surname (D11): where two words read on other lines of the card meet
 * ("GREGHARRIS": GREG and HARRIS on the back); else by the player table,
 * when exactly one row splits it ("MICHAELJORDAN"); else before the surname
 * of a name read elsewhere on the card ("BOBMILACKI": the back's ROBERT
 * MILACKI). Null when nothing settles it, or two places would.
 */
function splitGlued(g: GluedRead, s: NameSigns, ctx: NameContext): string[] | null {
  const W = g.word;
  const others = new Set(s.words.filter((w) => w.place !== g.place).map((w) => w.word));
  const both: string[][] = [];
  for (let i = MIN_PART; i <= W.length - MIN_PART; i++) {
    if (others.has(W.slice(0, i)) && others.has(W.slice(i))) both.push([W.slice(0, i), W.slice(i)]);
  }
  if (both.length === 1 && s.nameLike(both[0])) return both[0];
  if (both.length > 1) return null;
  const row = complete([W], tableOptions(ctx, null));
  const last = row ? key(row.last).toUpperCase() : "";
  if (row && last && W.endsWith(last) && W.length - last.length >= MIN_PART) return [W.slice(0, -last.length), last];
  const surnames = new Set([...s.front, ...s.heads, ...s.banners].filter((n) => n.place !== g.place).map((n) => key(n.words[n.words.length - 1] ?? "").toUpperCase()));
  const at = [...surnames].filter((sur) => sur.length >= SPLIT_WORD && W.endsWith(sur) && W.length - sur.length >= MIN_PART);
  if (at.length === 1) {
    const words = [W.slice(0, -at[0].length), at[0]];
    if (/[AEIOUY]/.test(words[0]) && s.nameLike(words)) return words;
  }
  return null;
}

/** The read's words found in the other's words in the same order, the last word the same. */
function foundInOrder(read: string[], other: string[]): boolean {
  const a = read.map(key);
  const b = other.map(key);
  if (a.length === 0 || a[a.length - 1] !== b[b.length - 1]) return false;
  let j = 0;
  for (const w of b) if (j < a.length && w === a[j]) j++;
  return j === a.length;
}

/** Same surname, or one letter apart in a surname of 5 or more letters (one misread letter). */
function nearSurname(a: NameRead, b: NameRead): boolean {
  const x = surnameOf(a);
  const y = surnameOf(b);
  if (x === y) return x.length > 0;
  return Math.min(x.length, y.length) >= 5 && Math.abs(x.length - y.length) <= 1 && editDistance(x, y) <= 1;
}

function knownGiven(word: string): boolean {
  return GIVEN_NAMES.has(word.toLowerCase().replace(/[^a-z]/g, ""));
}

/**
 * The first name checked against common given names (12R.5). A first name
 * that is not a common one but one letter away from one ("Fose", "Jose") is
 * a misread letter, often the same on both sides (same type). It is put
 * right only when the card's other text names the player with exactly one
 * of the near names ("Jose tied a club record"); otherwise the name is left
 * out (null). A name the player table knows is never touched.
 */
function checkFirstName(words: string[], text: string[], ctx: NameContext, suffix: string | null): string | null {
  if (words.length < 2) return words[0] ?? null;
  const k = words[0].toLowerCase().replace(/[^a-z]/g, "");
  if (k.length < 3 || k !== words[0].toLowerCase() || GIVEN_NAMES.has(k)) return words[0];
  const near: string[] = [];
  for (const g of GIVEN_NAMES) {
    if (g.length !== k.length) continue;
    let diff = 0;
    for (let i = 0; i < g.length && diff < 2; i++) if (g[i] !== k[i]) diff++;
    if (diff === 1) near.push(g);
  }
  if (near.length === 0 || confirm(words, tableOptions(ctx, suffix))) return words[0];
  const read = new Set(text.flatMap((l) => l.toLowerCase().split(/[^a-z]+/)));
  const found = near.filter((n) => read.has(n));
  return found.length === 1 ? titleWord(found[0]) : null;
}

/**
 * Names that are also everyday English words ("Young", "Will", "Rice"). In
 * a bio such a word proves the name only where its capital letter cannot
 * come from anything else: inside a sentence, or right beside the other
 * half of the name (12R final review). Lower case, letters only.
 */
const COMMON_NAME_WORDS = new Set(`
young will rice brown white green black gray grey hill king price long little bell wood woods stone rose bird fox
strong hunter cash may best moon hope grant frank mark bill art rich chase drew pat rusty jack ray guy rod sandy
dusty mo bob rob van miles major marshall bishop parker cook baker mason miller walker carter porter fisher taylor
turner page hall house ford field fields lane love joy sharp short small swift wise wolf lamb bass pike nice early
law lord earl duke prince knight hale hart west north south east sims day night winter summer spring snow frost hay
lee rush lynch power powers temple wells banks ball bush case cross dean dale hand bonds lucky storm reed
`.trim().split(/\s+/));

/**
 * The back's text calls the player by the surname or the first name ("Mills
 * became active", "Jim's most productive game"), written with a capital, on
 * a line that is not one of the name's own lines.
 */
function bodyNames(words: string[], s: NameSigns, used: Set<string>): string | null {
  const surname = key(words[words.length - 1]);
  const given = key(words[0]);
  const want = [surname, given].filter((w) => w.length >= 3);
  if (want.length === 0) return null;
  for (const l of s.body) {
    if (used.has(l.place)) continue;
    const allCaps = /\p{Lu}/u.test(l.raw) && !/\p{Ll}/u.test(l.raw);
    const toks = [...l.raw.matchAll(/\p{L}+/gu)].map((m) => ({ text: m[0], at: m.index ?? 0, key: key(m[0]) }));
    const hit = toks.some((t, i) => {
      const w = want.find((x) => t.key === x || (t.key.endsWith("s") && t.key.slice(0, -1) === x));
      if (!w || !/^\p{Lu}/u.test(t.text)) return false;
      if (!COMMON_NAME_WORDS.has(w)) return true;
      const before = l.raw.slice(0, t.at).trimEnd();
      const sentenceStart = before === "" || /[.!?:;"(“]$/.test(before);
      if (!allCaps && !sentenceStart) return true;
      const other = w === surname ? given : surname;
      return toks[i - 1]?.key === other || toks[i + 1]?.key === other;
    });
    if (hit) return l.place;
  }
  return null;
}

function nothing(places: Set<string>, names: string[] = []): NameDecision {
  return { player: null, names, agree: false, sure: false, conflict: false, observations: [], places };
}

type Pick = { read: NameRead; kind: ObservationKind; partner: NameRead | null; partnerKind: ObservationKind | null; fromBack: boolean; frontPart?: boolean };

/** Decides the player's name from the name signs (see the file's comment). */
export function decideName(s: NameSigns, ctx: NameContext): NameDecision {
  const places = new Set<string>();
  // Names read without their space, split (D11).
  const asRead = (g: GluedRead, words: string[]): NameRead => ({ words: words.map(titleWord), suffix: null, place: g.place, h: g.h, conf: g.conf, header: false, large: g.large });
  const frontSplit = s.frontGlued.flatMap((g) => {
    const w = splitGlued(g, s, ctx);
    return w ? [asRead(g, w)] : [];
  });
  const backSplit = s.backGlued.flatMap((g) => {
    const w = splitGlued(g, s, ctx);
    return w ? [asRead(g, w)] : [];
  });
  const fronts: { read: NameRead; kind: ObservationKind }[] = [
    ...s.front.map((read) => ({ read, kind: "front_name_line" as const })),
    ...frontSplit.map((read) => ({ read, kind: "front_glued_name" as const })),
  ];
  const backs: { read: NameRead; kind: ObservationKind }[] = [
    ...s.heads.map((read) => ({ read, kind: read.header ? ("back_header_name" as const) : ("back_heading_name" as const) })),
    ...backSplit.map((read) => ({ read, kind: "back_glued_name" as const })),
  ];

  let pick: Pick | null = null;
  // 1. A front name the back names too (same surname).
  for (const f of fronts) {
    const b = backs.find((x) => surnameOf(x.read) === surnameOf(f.read)) ?? backs.find((x) => nearSurname(x.read, f.read));
    if (b) {
      pick = { read: f.read, kind: f.kind, partner: b.read, partnerKind: b.kind, fromBack: false };
      break;
    }
  }
  // 2. Only part of the front's name was read ("NMHARDAWAY", "DAWAY", owner
  // scan 8; 1985 Topps football fronts print only the surname): the back's
  // name in large type whose surname that part shows, and only one such
  // name, is the name. The front's part is no sign of its own.
  if (!pick) {
    const backNames = [...s.banners.map((read) => ({ read, kind: "back_heading_name" as const })), ...backs];
    for (const g of s.frontGlued) {
      const hits = backNames.filter(({ read }) => {
        const sur = surnameOf(read).toUpperCase();
        if (read.words.length < 2 || sur.length < NAME_TAIL) return false;
        return (g.word.endsWith(sur) && g.word.length - sur.length <= BANNER_PREFIX) || (g.word.length >= NAME_TAIL && sur.length > g.word.length && sur.endsWith(g.word));
      });
      const distinct = new Set(hits.map((h) => display(h.read.words, h.read.suffix).toLowerCase()));
      if (distinct.size === 1) {
        pick = { read: hits[0].read, kind: hits[0].kind, partner: null, partnerKind: null, fromBack: true, frontPart: true };
        places.add(g.place);
        break;
      }
    }
  }
  // 3. Front and back name different people: a name header with a position on
  // the back is the back's own statement of the name; a large heading that
  // is not the front's name leaves the name unsettled.
  if (!pick && fronts.length > 0) {
    const lead = s.heads[0];
    if (lead?.header) pick = { read: lead, kind: "back_header_name", partner: null, partnerKind: null, fromBack: true };
    else if (lead?.large) return nothing(places);
    else pick = { read: fronts[0].read, kind: fronts[0].kind, partner: null, partnerKind: null, fromBack: false };
  }
  if (!pick && backs.length > 0) pick = { read: backs[0].read, kind: backs[0].kind, partner: null, partnerKind: null, fromBack: true };
  if (!pick) return nothing(places);

  const read = pick.read;
  const suffix = read.suffix ?? pick.partner?.suffix ?? null;
  places.add(read.place);
  if (pick.partner) places.add(pick.partner.place);
  // "KEN GRIFFEY, J" and no side shows the whole suffix: Jr. or Sr. is unknown, so no name.
  if (read.cut && !suffix) return nothing(places, [display(read.words, null)]);

  let words = [...read.words];
  let tableDone = false;
  // A back heading with middle names and no front name (D11).
  if (pick.fromBack && words.length >= 3) {
    const row = complete(words, tableOptions(ctx, suffix));
    if (row && key(row.last) === key(words[words.length - 1])) {
      words = [words[0], words[words.length - 1]];
      tableDone = true;
    }
  }
  // A surname read two ways (one letter): the table's spelling, else the clearer read.
  const partner = pick.partner;
  if (partner && surnameOf(partner) !== key(words[words.length - 1])) {
    const mine = confirm(words, tableOptions(ctx, suffix));
    const theirs = confirm([...words.slice(0, -1), partner.words[partner.words.length - 1]], tableOptions(ctx, suffix));
    if ((!mine && theirs) || (!mine && !theirs && partner.conf > read.conf)) words = [...words.slice(0, -1), partner.words[partner.words.length - 1]];
  }
  // "Fose" on the front, "Jose" on the back: a misread first letter; the
  // known given name is taken as read on the back.
  if (partner && words.length >= 2 && partner.words.length >= 2 && !knownGiven(words[0]) && knownGiven(partner.words[0])) {
    words = [partner.words[0], ...words.slice(1)];
  }
  const first = checkFirstName(words, s.text, ctx, suffix);
  if (first === null) return nothing(places, [display(words, suffix)]);
  const corrected = first !== words[0];
  if (corrected) words = [first, ...words.slice(1)];
  const player = display(words, suffix);

  // Observations: each place that names the player, with the name it gives.
  const obs: Observation[] = [];
  obs.push(observe("player", player, pick.kind, read.place));
  // The back's header named someone the front's name line does not: the front says otherwise.
  if (pick.fromBack && !pick.frontPart && fronts.length > 0) obs.push(observe("player", display(fronts[0].read.words, fronts[0].read.suffix), fronts[0].kind, fronts[0].read.place));
  const names = [player];
  if (partner) {
    let says = display(partner.words, suffix);
    if (foundInOrder(words, partner.words)) says = player;
    else if (key(partner.words[partner.words.length - 1]) === key(words[words.length - 1]) && partner.words.length >= 2 && words.length >= 2) {
      // Different first names, same surname (BOB, ROBERT): agreed when one table row lists both.
      const both = matchName([words[0], words[words.length - 1]], tableOptions(ctx, suffix)).some((r) =>
        matchName([partner.words[0], words[words.length - 1]], tableOptions(ctx, suffix)).some((q) => q.sport === r.sport && q.first === r.first && q.born === r.born && q.firstSeason === r.firstSeason),
      );
      if (both) says = player;
    }
    obs.push(observe("player", says, pick.partnerKind!, partner.place));
    if (says !== player) names.push(says);
    else if (display(partner.words, suffix) !== player) names.push(display(partner.words, suffix));
  }
  // Other back names of the same person (a glued heading and a header both read).
  for (const b of backs) {
    if (b.read === partner || b.read === read || places.has(b.read.place)) continue;
    if (foundInOrder(words, b.read.words)) {
      obs.push(observe("player", player, b.kind, b.read.place));
      places.add(b.read.place);
    }
  }
  const body = bodyNames(words, s, places);
  if (body) obs.push(observe("player", player, "back_body_name", body));
  // The table confirms the name as shown (two words, or completed by exactly one row).
  if (words.length <= 2 || tableDone) {
    if (confirm(words, tableOptions(ctx, suffix))) obs.push(observe("player", player, "table_name", "player table", "table"));
  }
  const d = decide(obs, "player", player);
  // A conflict that holds the card: a printed sign names another surname
  // (another person). The same surname with another first name (BILLY,
  // WILLIAM) only leaves the name unsure (D11).
  const surname = key(words[words.length - 1]);
  const otherPerson = obs.some((o) => o.kind !== "table_name" && key(o.value.split(" ").filter((w) => !/^(?:jr|sr|ii|iii|iv)\.?$/i.test(w)).at(-1) ?? "") !== surname);
  return {
    player,
    names: names.slice(0, 5),
    // Front and back name the same person: the surname is agreed (the first name may still differ).
    agree: pick.frontPart === true || (partner != null && surnameOf(partner) === key(words[words.length - 1])),
    sure: d.sure && !corrected,
    conflict: d.conflict && otherPerson,
    observations: obs,
    places,
  };
}
