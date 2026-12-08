/**
 * The bundled player table (data/players/players.tsv.gz, built by
 * scripts/build-players.ts, sources and licences in data/players/README.md).
 *
 * Loaded on the first lookup, never at import, and kept in memory once. Rows
 * stay as text lines under their surname and are split only when asked for.
 *
 * Rules (the plan's section "The bundled player table"):
 * - Exact surname, case, accents and punctuation aside. No spelling repair,
 *   no nearest name.
 * - A row matches a read name when every read given word is the row's first
 *   name, one of its given names or one of its nicknames. Initials match
 *   nothing.
 * - confirm: at least one row matches. complete: only when exactly one row
 *   matches after sport and year, by one of the three ways in D11 (split a
 *   glued name, drop middle names, take the table's form of the first name).
 * - A surname alone is never given a first name. The table never gives a year.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

export type PlayerSport = "baseball" | "basketball" | "hockey" | "football";

export interface PlayerRow {
  sport: PlayerSport;
  last: string;
  first: string;
  given: string[];
  nicks: string[];
  suffix: string;
  born: number | null;
  firstSeason: number | null;
  lastSeason: number | null;
}

export interface MatchOptions {
  sport?: PlayerSport | null;
  year?: number | null;
  /**
   * The suffix printed with the name ("Jr.", "Sr.", "II"; "" for none), when
   * given: only rows with that suffix match. Printing convention: a card
   * prints the suffix with the name (1990 Topps "Ken Griffey, Jr.", 1989
   * Upper Deck "Ken Griffey Jr."), so a name read without one is not a Jr. or
   * Sr. row, and two Ken Griffey rows never confirm a plain "Ken Griffey".
   */
  suffix?: string | null;
}

/** The card's name is only a name when it has a first word and a surname. */
const MIN_PART = 2;
// Longest single word tried as a glued name (a longer one is not a name).
const MAX_GLUED = 40;
const SUFFIX_WORDS = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
// Printing convention: a set is issued around the season it shows (a 1990 set
// shows the 1989 season and can be on sale in the winter before), so a card
// year is taken as fitting from one year before the first season to one year
// after the last. Without seasons, a pro career starts at about 17 and ends
// by about 48 (Table "Without seasons" in the plan).
const YEAR_SLACK = 1;
const CAREER_START_AGE = 17;
const CAREER_END_AGE = 48;

/** Lower case, accents removed, letters and digits only inside a word. */
export function foldWord(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

let index: Map<string, string[]> | null = null;

function filePath(): string {
  return path.join(process.cwd(), "data", "players", "players.tsv.gz");
}

function load(): Map<string, string[]> {
  if (index) return index;
  const text = gunzipSync(readFileSync(filePath())).toString("utf8");
  const map = new Map<string, string[]>();
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    if (end > start) {
      const line = text.slice(start, end);
      const a = line.indexOf("\t");
      const b = line.indexOf("\t", a + 1);
      const key = foldWord(line.slice(a + 1, b));
      const list = map.get(key);
      if (list) list.push(line);
      else map.set(key, [line]);
    }
    start = end + 1;
  }
  index = map;
  return map;
}

/** For tests: forget the loaded table (memory measuring). */
export function unloadPlayersForTests(): void {
  index = null;
}

function num(s: string): number | null {
  const n = Number(s);
  return s && Number.isFinite(n) ? n : null;
}

function parseRow(line: string): PlayerRow {
  const [sport, last, first, given, nicks, suffix, born, fs, ls] = line.split("\t");
  return {
    sport: sport as PlayerSport,
    last,
    first,
    given: given ? given.split(" ") : [],
    nicks: nicks ? nicks.split("|") : [],
    suffix: suffix ?? "",
    born: num(born),
    firstSeason: num(fs),
    lastSeason: num(ls),
  };
}

function yearFits(r: PlayerRow, year: number): boolean {
  const lo = r.firstSeason != null ? r.firstSeason - YEAR_SLACK : r.born != null ? r.born + CAREER_START_AGE : null;
  const hi = r.lastSeason != null ? r.lastSeason + YEAR_SLACK : r.born != null ? r.born + CAREER_END_AGE : null;
  return (lo == null || year >= lo) && (hi == null || year <= hi);
}

/**
 * The first read word must be the row's first name, its first given name or
 * a whole one word nickname (a middle name read first is not a match: "Louis
 * Aaron" is not Hank Aaron). Later words may be any given name. A whole
 * nickname matches as a whole read phrase ("Air Jordan"), never by one of its
 * words.
 */
function givenWordsMatch(r: PlayerRow, words: string[], surname: string): boolean {
  const nicks = new Set(r.nicks.map((n) => foldWord(n)).filter(Boolean));
  if (nicks.has(words.join("")) || nicks.has(words.join("") + surname)) return true;
  const first = foldWord(r.first);
  const givens = r.given.map(foldWord).filter(Boolean);
  const head = words[0];
  if (!(head === first || head === givens[0] || nicks.has(head))) return false;
  const known = new Set<string>([first, ...givens, ...nicks]);
  return words.slice(1).every((w) => known.has(w));
}

function filtered(rows: PlayerRow[], opts: MatchOptions): PlayerRow[] {
  const suffix = opts.suffix == null ? null : foldWord(opts.suffix);
  return rows.filter(
    (r) => (!opts.sport || r.sport === opts.sport) && (opts.year == null || yearFits(r, opts.year)) && (suffix == null || foldWord(r.suffix) === suffix),
  );
}

function rowsFor(surnameKey: string, given: string[]): PlayerRow[] {
  const lines = load().get(surnameKey);
  if (!lines) return [];
  return lines.map(parseRow).filter((r) => givenWordsMatch(r, given, surnameKey));
}

function readWords(words: string[]): string[] {
  const w = words.map(foldWord).filter(Boolean);
  while (w.length > 1 && SUFFIX_WORDS.has(w[w.length - 1])) w.pop();
  return w;
}

/**
 * Rows matching the read name. Surnames of more than one word ("Van Slyke",
 * "De La Rosa"): the last one, two and three read words are tried as the
 * surname. One read word is a glued name only when it splits into a first
 * name and a surname the table knows ("MICHAELJORDAN"); a surname alone
 * matches nothing. Sport and year narrow the rows when they are given.
 */
export function matchName(words: string[], opts: MatchOptions = {}): PlayerRow[] {
  const w = readWords(words);
  const found: PlayerRow[] = [];
  const seen = new Set<string>();
  const take = (rows: PlayerRow[]) => {
    for (const r of rows) {
      const k = [r.sport, r.last, r.first, r.given.join(" "), r.born, r.firstSeason].join("\t");
      if (!seen.has(k)) {
        seen.add(k);
        found.push(r);
      }
    }
  };
  if (w.length >= 2) {
    for (let n = 1; n <= 3 && n < w.length; n++) {
      const given = w.slice(0, w.length - n);
      if (given.some((g) => g.length < MIN_PART)) continue; // initials match nothing
      take(rowsFor(w.slice(w.length - n).join(""), given));
    }
  } else if (w.length === 1 && w[0].length >= 2 * MIN_PART && w[0].length <= MAX_GLUED && !load().has(w[0])) {
    // A word that is already a surname in the table is a surname, not a glued name.
    const g = w[0];
    for (let i = MIN_PART; i <= g.length - MIN_PART; i++) take(rowsFor(g.slice(i), [g.slice(0, i)]));
  }
  return filtered(found, opts);
}

export interface Confirmation {
  rows: PlayerRow[];
  /** Set only when every matching row has the same sport. */
  sport: PlayerSport | null;
}

/** One sign for the name as read: at least one row matches. */
export function confirm(words: string[], opts: MatchOptions = {}): Confirmation | null {
  const rows = matchName(words, opts);
  if (!rows.length) return null;
  const sport = rows.every((r) => r.sport === rows[0].sport) ? rows[0].sport : null;
  return { rows, sport };
}

export interface Completion {
  first: string;
  last: string;
  row: PlayerRow;
}

/**
 * The table's form of the name ("Greg Allen Harris" gives "Greg Harris",
 * "Robert Milacki" gives "Bob Milacki", "MICHAELJORDAN" gives "Michael
 * Jordan"), only when exactly one row matches after sport and year. Two
 * Greg Harris rows complete nothing; no suffix is ever added.
 */
export function complete(words: string[], opts: MatchOptions = {}): Completion | null {
  let rows = matchName(words, opts);
  // With a year, a row with no birth year and no seasons cannot be checked
  // against it, so it does not count toward "exactly one row".
  if (opts.year != null) rows = rows.filter((r) => r.born != null || r.firstSeason != null || r.lastSeason != null);
  if (rows.length !== 1) return null;
  const r = rows[0];
  if (!r.first) return null;
  return { first: r.first, last: r.last, row: r };
}
