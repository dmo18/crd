// Builds data/players/players.tsv.gz, the bundled player table.
// RUN BY HAND ONLY: `npx tsx scripts/build-players.ts --scratch <folder>`.
// It is never run by the app, the tests or the Dockerfile.
//
// Sources (no key, no sign up), see data/players/README.md:
//  - Baseball: Chadwick Bureau Register people-0.csv to people-f.csv
//    (raw.githubusercontent.com), people with a first MLB season.
//  - Basketball, hockey, football: the Wikidata query service (plain GET).
// Everything downloaded is untrusted data: it is only parsed, never run.
// Downloads are kept in a scratch folder outside the repo, so a second run
// does not fetch again. Two seconds between outside calls.
// Same input gives the same bytes: rows are sorted and the gzip header has
// no time stamp.
import { gzipSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const USER_AGENT = "CardVaultPlayerTable/1.0";
const PAUSE_MS = 2000;
const IDS_PER_PAGE = 150; // ids per detail query, keeps the GET address short
const MAX_ZIPPED = 3 * 1024 * 1024;
// Counts the plan lists. A sport under 80 percent of its count stops the build.
const PLAN_COUNTS = { baseball: 23803, basketball: 9745, hockey: 14046, football: 28918 } as const;
type Sport = keyof typeof PLAN_COUNTS;
const OUT_FILE = path.resolve(__dirname, "../data/players/players.tsv.gz");
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

export interface Row {
  sport: Sport;
  last: string;
  first: string;
  given: string; // space separated words
  nicks: string; // separated by |
  suffix: string;
  born: string;
  firstSeason: string;
  lastSeason: string;
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const SCRATCH = arg("--scratch", "");
if (!SCRATCH) {
  console.error("Give a scratch folder outside the repo: --scratch <folder>");
  process.exit(1);
}

let lastCall = 0;
async function politeGet(url: string, accept: string): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const wait = lastCall + PAUSE_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(90_000) });
      if (res.ok) return await res.text();
      console.error(`  ${res.status} from ${new URL(url).host}, attempt ${attempt}`);
    } catch (e) {
      console.error(`  failed (${(e as Error).message}), attempt ${attempt}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
  throw new Error(`source did not answer: ${new URL(url).host}`);
}

async function cached(file: string, url: string, accept: string): Promise<string> {
  const p = path.join(SCRATCH, file);
  try {
    return await readFile(p, "utf8");
  } catch {
    const text = await politeGet(url, accept);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, text);
    return text;
  }
}

function clean(s: string): string {
  return s.replace(/[\u2013\u2014]/g, "-").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Small CSV reader with quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function baseball(): Promise<Row[]> {
  const out: Row[] = [];
  for (const d of "0123456789abcdef") {
    const file = `chadwick/people-${d}.csv`;
    console.log(`baseball: ${file}`);
    const url = `https://raw.githubusercontent.com/chadwickbureau/register/master/data/people-${d}.csv`;
    const rows = parseCsv(await cached(file, url, "text/csv"));
    const head = rows[0];
    const col = (n: string) => {
      const i = head.indexOf(n);
      if (i < 0) throw new Error(`column ${n} missing in ${file}`);
      return i;
    };
    const [iL, iF, iG, iS, iN, iB, iP, iQ] = ["name_last", "name_first", "name_given", "name_suffix", "name_nick", "birth_year", "mlb_played_first", "mlb_played_last"].map(col);
    for (const r of rows.slice(1)) {
      if (r.length < head.length || !r[iP]) continue;
      const last = clean(r[iL]);
      if (!last) continue;
      out.push({
        sport: "baseball", last, first: clean(r[iF]), given: clean(r[iG]),
        nicks: clean(r[iN]).split(/\s*[,;|]\s*/).filter(Boolean).join("|"),
        suffix: clean(r[iS]), born: clean(r[iB]), firstSeason: clean(r[iP]), lastSeason: clean(r[iQ]),
      });
    }
  }
  return out;
}

const WD = "https://query.wikidata.org/sparql";
const wdGet = (q: string) => `${WD}?format=json&query=${encodeURIComponent(q)}`;
const Binding = z.record(z.string(), z.object({ value: z.string() }));
const WdAnswer = z.object({ results: z.object({ bindings: z.array(Binding) }) });

async function wdQuery(file: string, q: string) {
  const text = await cached(file, wdGet(q), "application/sparql-results+json");
  return WdAnswer.parse(JSON.parse(text)).results.bindings;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Splits a label into first name, surname and suffix. Surname: the family
 *  name when Wikidata has one and the label holds it, else the last word. */
export function splitLabel(label: string, families: string[]): { first: string; last: string; suffix: string } | null {
  const words = clean(label).split(" ").map((w) => w.replace(/,+$/, "")).filter(Boolean);
  let suffix = "";
  while (words.length > 1 && SUFFIXES.has(norm(words[words.length - 1]))) {
    suffix = suffix ? `${words.pop()} ${suffix}` : words.pop()!;
  }
  if (words.length === 0) return null;
  const nw = words.map(norm);
  for (const fam of families) {
    const fw = clean(fam).split(" ").map(norm).filter(Boolean);
    if (!fw.length) continue;
    for (let i = words.length - fw.length; i >= 0; i--) {
      if (fw.every((w, k) => nw[i + k] === w)) {
        const before = words.slice(0, i);
        const after = words.slice(i + fw.length);
        const first = before.length ? before[0] : after[0] ?? "";
        return { first, last: words.slice(i, i + fw.length).join(" "), suffix };
      }
    }
  }
  if (words.length === 1) return { first: "", last: words[0], suffix };
  return { first: words[0], last: words[words.length - 1], suffix };
}

async function wikidata(sport: Sport, idClause: string): Promise<Row[]> {
  console.log(`${sport}: listing ids`);
  const idRows = await wdQuery(`wikidata/${sport}-ids.json`, `SELECT DISTINCT ?p WHERE { ${idClause} }`);
  const ids = idRows.map((b) => b.p.value.replace("http://www.wikidata.org/entity/", "")).filter((s) => /^Q\d+$/.test(s));
  ids.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  console.log(`${sport}: ${ids.length} ids`);
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_PAGE) {
    const page = ids.slice(i, i + IDS_PER_PAGE);
    const q = `SELECT ?p (SAMPLE(?l) AS ?label)
 (GROUP_CONCAT(DISTINCT ?fam; separator="|") AS ?fams) (GROUP_CONCAT(DISTINCT ?giv; separator="|") AS ?givs)
 (GROUP_CONCAT(DISTINCT ?bn; separator="|") AS ?bns) (GROUP_CONCAT(DISTINCT ?nk; separator="|") AS ?nks)
 (MIN(?by) AS ?born) (MIN(?ws) AS ?start) (MAX(?we) AS ?end) WHERE {
 VALUES ?p { ${page.map((x) => `wd:${x}`).join(" ")} }
 ?p rdfs:label ?l FILTER(lang(?l) = "en")
 OPTIONAL { ?p wdt:P734 ?f. ?f rdfs:label ?fam FILTER(lang(?fam) = "en") }
 OPTIONAL { ?p wdt:P735 ?g. ?g rdfs:label ?giv FILTER(lang(?giv) = "en") }
 OPTIONAL { ?p wdt:P1477 ?bn }
 OPTIONAL { ?p wdt:P1449 ?nk FILTER(lang(?nk) = "en") }
 OPTIONAL { ?p wdt:P569 ?bd. BIND(YEAR(?bd) AS ?by) }
 OPTIONAL { ?p wdt:P2031 ?s. BIND(YEAR(?s) AS ?ws) }
 OPTIONAL { ?p wdt:P2032 ?e. BIND(YEAR(?e) AS ?we) }
} GROUP BY ?p`;
    console.log(`${sport}: page ${i / IDS_PER_PAGE + 1} of ${Math.ceil(ids.length / IDS_PER_PAGE)}`);
    for (const b of await wdQuery(`wikidata/${sport}-${String(i / IDS_PER_PAGE).padStart(4, "0")}.json`, q)) {
      const label = b.label?.value ?? "";
      const split = splitLabel(label, (b.fams?.value ?? "").split("|").filter(Boolean).sort());
      if (!split || !split.last || /^Q\d+$/.test(label)) continue;
      const given = new Set<string>();
      // The order of GROUP_CONCAT values is not fixed, so sort them (birth name first).
      const sorted = (v?: string) => (v ?? "").split("|").sort();
      for (const g of [...sorted(b.bns?.value), ...sorted(b.givs?.value)]) {
        for (const w of clean(g).split(" ")) if (w && !SUFFIXES.has(norm(w)) && norm(w) !== norm(split.last) && norm(w) !== norm(split.first)) given.add(w);
      }
      const year = (v?: string) => (v && /^-?\d{1,4}$/.test(v) && Number(v) > 0 ? v : "");
      out.push({
        sport, last: split.last, first: split.first, given: [...given].join(" "),
        nicks: [...new Set((b.nks?.value ?? "").split("|").map(clean).filter(Boolean))].sort().join("|"),
        suffix: split.suffix, born: year(b.born?.value), firstSeason: year(b.start?.value), lastSeason: year(b.end?.value),
      });
    }
  }
  return out;
}

export function toLines(rows: Row[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) {
    seen.add([r.sport, r.last, r.first, r.given, r.nicks, r.suffix, r.born, r.firstSeason, r.lastSeason].map(clean).join("\t"));
  }
  return [...seen].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

async function main() {
  const all: Row[] = [];
  const counts: Record<string, number> = {};
  const sports: [Sport, () => Promise<Row[]>][] = [
    ["baseball", baseball],
    ["basketball", () => wikidata("basketball", "?p wdt:P2685 [].")],
    ["hockey", () => wikidata("hockey", "{ ?p wdt:P3522 [] } UNION { ?p wdt:P3598 [] }")],
    ["football", () => wikidata("football", "?p wdt:P3561 [].")],
  ];
  for (const [sport, run] of sports) {
    let rows: Row[];
    try {
      rows = await run();
    } catch (e) {
      console.error(`STOP: ${sport}: ${(e as Error).message}`);
      process.exit(2);
    }
    counts[sport] = rows.length;
    console.log(`${sport}: ${rows.length} rows (plan ${PLAN_COUNTS[sport]})`);
    if (rows.length < 0.8 * PLAN_COUNTS[sport]) {
      console.error(`STOP: ${sport} has under 80 percent of the plan's count`);
      process.exit(3);
    }
    all.push(...rows);
  }
  const lines = toLines(all);
  const text = lines.join("\n") + "\n";
  const zipped = gzipSync(Buffer.from(text, "utf8"), { level: 9 });
  console.log(`rows: ${lines.length}, text ${text.length} bytes, zipped ${zipped.length} bytes`);
  if (zipped.length > MAX_ZIPPED) {
    console.error("STOP: zipped file is over 3 MB, not written");
    process.exit(4);
  }
  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, zipped);
  console.log(`written ${OUT_FILE}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
