// Reading test bench. Run: npm run bench:reading [-- --out result.json]
// Options (src/lib/free/bench/args.ts): --split tune, --card <id>, --show-text.
// Reads real card photos with the free reader and scores each field.
// Fixtures: tests/fixtures/real-cards. More cards: set READING_BENCH_DIR to a
// folder with answers.json (same format) and the photo files, or give --dir
// <folder> to use that folder alone. npm run bench:all runs every set.
// Photos reach the reader through readForRecognition, the function the scan
// queue uses (the photo is copied into a temporary working folder first).
// A many-cards scan may list photoCards: how many cards each photo holds.
// OFFLINE: no catalog is given to the reader, the Wikidata lookup is replaced
// by a stub, and fetch is replaced so any network call stops the run.
// READING_BENCH_CACHE=<folder>: keep the reader's text of tuning cards there
// and use it again on the next run (rules work without new reads). Held back
// cards are never cached. Clear the folder after a change to the reader.
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { FreeRecognizer } from "../src/lib/free/recognizer";
import { findCardShapes } from "../src/lib/free/find-cards";
import { closeTextReader, getPictureEngine, getTextReader, type OcrResult, type TextReader } from "../src/lib/free/ocr";
import { parseBenchArgs, showsCards, wanted } from "../src/lib/free/bench/args";
import { skipNeedsTruth } from "../src/lib/free/bench/truth";
import {
  FIELDS, answerInText, checkBar, countFiled, fieldTotals, markCard, matchItems, summarize, sureMarks,
  type Answer, type CardMarks, type Field, type ReadCertainty, type ReadValues, type Summary, type TextHolds,
} from "../src/lib/free/bench/score";
import { REVIEW_THRESHOLD, type RecognitionPhoto, type Recognizer } from "../src/lib/recognition/types";

let networkCalls = 0;
globalThis.fetch = (async (input: unknown) => {
  networkCalls++;
  throw new Error(`bench is offline: blocked fetch of ${String(input)}`);
}) as typeof fetch;

const answerValue = z.union([z.string(), z.number(), z.null()]);
const expectedCard = z.object({
  answer: z.object(Object.fromEntries(FIELDS.map((f) => [f, answerValue])) as Record<Field, typeof answerValue>),
  mayBeBlank: z.array(z.enum(FIELDS)).default([]),
});
const answersSchema = z.object({
  // Many-cards scans (owner scan 8): photos in the order sent, the cards they hold.
  scans: z.array(z.object({
    id: z.string().min(1),
    mode: z.literal("multi"),
    photos: z.array(z.string()).min(1).max(12),
    // How many cards each photo holds (counted by eye), in the order of photos.
    // Null when the card count is not known yet (add-owner-scan writes null).
    photoCards: z.array(z.number().int().min(0).max(30)).nullable().optional(),
    cards: z.array(expectedCard).min(1),
    split: z.enum(["tune", "holdout"]).optional(),
    needsTruth: z.boolean().optional(),
  })).default([]),
  cards: z.array(z.object({
    id: z.string().min(1),
    front: z.string(),
    back: z.string().optional(),
    answer: z.object(Object.fromEntries(FIELDS.map((f) => [f, answerValue])) as Record<Field, typeof answerValue>),
    mayBeBlank: z.array(z.enum(FIELDS)).default([]),
    split: z.enum(["tune", "holdout"]).optional(),
    needsTruth: z.boolean().optional(),
  })),
});

type BenchCard = {
  id: string; split: string; dir: string; front: string; back?: string;
  answer: Answer; mayBeBlank: Field[];
};
type BenchScan = { id: string; split: string; dir: string; photos: string[]; photoCards?: number[]; answers: Answer[] };

async function loadDir(dir: string): Promise<{ cards: BenchCard[]; scans: BenchScan[]; skipped: number }> {
  const parsed = answersSchema.parse(JSON.parse(await readFile(path.join(dir, "answers.json"), "utf8")));
  // Entries with needsTruth wait for their answers: they are skipped and counted.
  const cardsKept = skipNeedsTruth(parsed.cards);
  const scansKept = skipNeedsTruth(parsed.scans);
  return {
    skipped: cardsKept.skipped + scansKept.skipped,
    cards: cardsKept.kept.map((c) => ({
      id: c.id, split: c.split ?? "all", dir, front: c.front, back: c.back,
      answer: c.answer as Answer, mayBeBlank: c.mayBeBlank,
    })),
    scans: scansKept.kept.map((s) => ({ id: s.id, split: s.split ?? "all", dir, photos: s.photos, photoCards: s.photoCards ?? undefined, answers: s.cards.map((c) => c.answer as Answer) })),
  };
}

// The scan queue gives the recognizer the stored working copy through
// readForRecognition (src/lib/images/store.ts). The bench does the same: the
// photo becomes a working copy in a temporary data folder and goes through
// that function. A JPEG that is already upright is copied as it is (as the
// queue's working copy is); any other file is first turned upright and saved
// as JPEG (quality 90), as the upload step does.
type Store = typeof import("../src/lib/images/store");
let store: Store | null = null;
let tempData = "";

async function setupStore(): Promise<void> {
  tempData = await mkdtemp(path.join(os.tmpdir(), "crd-bench-"));
  process.env.DATA_DIR = tempData;
  process.env.SESSION_SECRET ??= "bench-only-session-secret-0123456789abcdef";
  store = await import("../src/lib/images/store");
  await mkdir(store.workDir(), { recursive: true });
}

async function viaQueue(file: string, role: RecognitionPhoto["role"]): Promise<RecognitionPhoto> {
  if (!store) throw new Error("store not ready");
  const id = randomUUID();
  const work = path.join(store.workDir(), `${id}.jpg`);
  const raw = await readFile(file);
  const meta = await sharp(raw).metadata();
  if (meta.format === "jpeg" && (meta.orientation ?? 1) === 1) await copyFile(file, work);
  else await writeFile(work, await sharp(raw).rotate().jpeg({ quality: 90 }).toBuffer());
  const got = await store.readForRecognition({ file: `${id}.avif`, workFile: `${id}.jpg` });
  return { role, ...got };
}

function readValues(item: Awaited<ReturnType<Recognizer["recognize"]>>[number] | undefined): ReadValues {
  if (!item) return {};
  return {
    sport: item.sport, year: item.year, brand: item.brand, setName: item.setName,
    cardNumber: item.cardNumber, player: item.player, team: item.team,
  };
}

const MARK = { right: "+", wrong: "x", blank: "-" } as const;
const LETTER: Record<Field, string> = { sport: "S", year: "Y", brand: "B", setName: "E", cardNumber: "N", player: "P", team: "T" };
const pct = (x: number) => `${Math.round(x * 100)}%`;

type CardResult = {
  id: string; split: string; read: ReadValues; marks: CardMarks;
  certainty: ReadCertainty; confidence: number; filed: boolean;
  /** Does the reader's text hold the answer (surname, number, maker word)? */
  holds: TextHolds; seconds: number;
};
/** A many-cards scan: items made against cards expected, and items made that stand for no card. */
type ScanResult = {
  id: string; split: string; made: number; expected: number; missing: number; extra: number; extraFiled: number; seconds: number;
  /** Cards the finder found in each photo, and the cards each photo holds (when the truth says). */
  found: number[]; photoCards: number[] | null;
};

function table(title: string, summary: Summary): string[] {
  const lines = ["", title, "field      fill  wrong  r/x/-"];
  for (const s of summary.fields) {
    lines.push(`${s.field.padEnd(10)} ${pct(s.fillRate).padStart(4)} ${pct(s.wrongRate).padStart(6)}  ${s.right}/${s.wrong}/${s.blank}`);
  }
  lines.push(`overall wrong ${pct(summary.overallWrongRate)} of ${summary.filled} filled`);
  return lines;
}

function section(name: string, results: CardResult[], scans: ScanResult[] = []) {
  const summary = summarize(results.map((r) => r.marks));
  const sure = summarize(results.map((r) => sureMarks(r.marks, r.certainty)));
  const counted = countFiled(results);
  // An item that stands for no card and was filed on its own is a wrongly filed card too.
  const extraFiled = scans.reduce((n, s) => n + s.extraFiled, 0);
  const filed = { ...counted, filed: counted.filed + extraFiled, filedWrong: counted.filedWrong + extraFiled };
  const bar = checkBar(summary, sure, filed);
  const lines: string[] = [`== ${name} (${results.length} cards)`];
  // Held back cards are the honest exam: only their totals are printed.
  // Per card: the marks of all fields, then those of the sure fields only
  // ("?" an unsure filled field), the confidence and "filed" when filed alone.
  if (showsCards(name)) lines.push(`${"".padEnd(14)}${FIELDS.map((f) => LETTER[f]).join("")}  sure`);
  for (const r of showsCards(name) ? results : []) {
    const sureText = FIELDS.map((f) => (r.marks[f] !== "blank" && r.read[f] != null && r.certainty[f] !== "sure" ? "?" : MARK[sureMarks(r.marks, r.certainty)[f]])).join("");
    lines.push(`${r.id.slice(0, 13).padEnd(14)}${FIELDS.map((f) => MARK[r.marks[f]]).join("")}  ${sureText}  ${r.confidence.toFixed(2)}${r.filed ? " filed" : ""}`);
    for (const f of FIELDS) if (r.marks[f] === "wrong") lines.push(`  wrong ${f} (${r.certainty[f] ?? "unsure"}): ${String(r.read[f])}`);
  }
  lines.push(...table("All filled fields (sure and unsure)", summary));
  lines.push(...table("Sure fields only", sure));
  // Cards whose player, year, brand and number are all filled and sure.
  const fullySure = results.filter((r) => (["player", "year", "brand", "cardNumber"] as const).every((f) => r.read[f] != null && r.certainty[f] === "sure")).length;
  lines.push("", `filed automatically: ${filed.filed} of ${filed.cards} cards, ${filed.filedWrong} of them with a wrong field`);
  lines.push(`player, year, brand and number all sure: ${fullySure} of ${results.length} cards`);
  for (const sc of scans) {
    lines.push(`many-cards scan ${showsCards(name) ? sc.id : "(held back)"}: ${sc.made} items made for ${sc.expected} cards, ${sc.missing} cards missing, ${sc.extra} items extra, ${sc.seconds.toFixed(1)} s${showsCards(name) && sc.photoCards ? `, cards found per photo ${sc.found.map((f, i) => `${f} of ${sc.photoCards![i] ?? "?"}`).join(", ")}` : ""}`);
  }
  // The numbers bench:all prints, one object per split (held back splits: totals only).
  const shown = showsCards(name);
  const photoScans = scans.filter((s) => s.photoCards);
  const stats = {
    cards: results.length,
    seconds: results.reduce((n, r) => n + r.seconds, 0),
    secondsPerCard: results.length ? results.reduce((n, r) => n + r.seconds, 0) / results.length : 0,
    many: {
      scans: scans.length,
      made: scans.reduce((n, s) => n + s.made, 0),
      expected: scans.reduce((n, s) => n + s.expected, 0),
      missing: scans.reduce((n, s) => n + s.missing, 0),
      extra: scans.reduce((n, s) => n + s.extra, 0),
    },
    photos: {
      found: photoScans.reduce((n, s) => n + s.found.reduce((a, b) => a + b, 0), 0),
      expected: photoScans.reduce((n, s) => n + (s.photoCards ?? []).reduce((a, b) => a + b, 0), 0),
      perPhoto: shown ? photoScans.map((s) => ({ scan: s.id, found: s.found, expected: s.photoCards })) : [],
    },
    fields: fieldTotals(summary),
    sureFields: fieldTotals(sure),
    wrongSure: sure.fields.reduce((n, f) => n + f.wrong, 0),
    filed: filed.filed,
    wronglyFiled: filed.filedWrong,
    fullySure,
    // Held back cards: the text is not looked at, so no number is made.
    text: shown ? {
      of: results.length,
      surname: results.filter((r) => r.holds.surname).length,
      number: results.filter((r) => r.holds.number).length,
      maker: results.filter((r) => r.holds.maker).length,
    } : null,
  };
  lines.push(`seconds per card: ${stats.secondsPerCard.toFixed(1)}`);
  if (stats.text) lines.push(`answer in the text: surname ${stats.text.surname}, number ${stats.text.number}, maker word ${stats.text.maker} of ${stats.text.of} cards`);
  lines.push(`BAR: ${bar.pass ? "PASS" : "FAIL"}`);
  for (const why of bar.reasons) lines.push(`  ${why}`);
  return { text: lines.join("\n"), summary, sure, filed, bar, fullySure, stats };
}

function showText(side: string, r: OcrResult | null) {
  console.log(`  -- ${side}${r ? ` (passes ${r.passes ?? "?"}, crops ${r.crops ?? 0})` : ": no read"}`);
  for (const l of r?.lines ?? []) {
    const b = l.box;
    const at = [b.x, b.y, b.w, b.h].map((v) => v.toFixed(2)).join(" ");
    console.log(`  ${at}  ${l.confidence.toFixed(2)} ${(l.source ?? "page").padEnd(6)} ${l.text}`);
  }
}

async function main() {
  const args = parseBenchArgs(process.argv.slice(2));
  const outPath = args.out;

  const dirs = args.dir ? [path.resolve(args.dir)] : [path.resolve("tests/fixtures/real-cards")];
  if (!args.dir && process.env.READING_BENCH_DIR) dirs.push(path.resolve(process.env.READING_BENCH_DIR));
  const loaded = await Promise.all(dirs.map(loadDir));
  const skipped = loaded.reduce((n, l) => n + l.skipped, 0);
  console.error(`needsTruth entries skipped: ${skipped}`);
  const cards = loaded.flatMap((l) => l.cards).filter((c) => wanted(args, c));
  const scans = loaded.flatMap((l) => l.scans).filter((s) => wanted(args, s));
  if (args.showText && cards.some((c) => !showsCards(c.split))) throw new Error("--show-text is not allowed on held back cards");

  // No catalog, and the player lookup is a stub: nothing leaves this machine.
  const reads: (OcrResult | null)[] = [];
  const base = getTextReader();
  const cacheDir = process.env.READING_BENCH_CACHE ? path.resolve(process.env.READING_BENCH_CACHE) : null;
  if (cacheDir) await mkdir(cacheDir, { recursive: true });
  let cacheable = false;
  const cached = async (image: Buffer, options: Parameters<TextReader["read"]>[1]): Promise<OcrResult | null> => {
    if (!cacheDir || !cacheable) return base.read(image, options).catch(() => null);
    const file = path.join(cacheDir, `${createHash("sha256").update(image).update(JSON.stringify(options ?? {})).digest("hex")}.json`);
    const hit = await readFile(file, "utf8").then((t) => JSON.parse(t) as OcrResult | null).catch(() => undefined);
    if (hit !== undefined) return hit;
    const r = await base.read(image, options).catch(() => null);
    await writeFile(file, JSON.stringify(r));
    return r;
  };
  const reader: TextReader = {
    read: async (image, options) => {
      const r = await cached(image, options);
      reads.push(r);
      if (!r) throw new Error("no read");
      return r;
    },
  };
  await setupStore();
  // How many cards were found in each photo: the pipeline's own record (the
  // new finder, or the old one where it was the fallback), as the queue runs it.
  let foundIn: number[] = [];
  const recognizer: Recognizer = new FreeRecognizer({
    reader, findShapes: findCardShapes, pictures: getPictureEngine(), lookup: async () => null,
    onSides: (r) => { foundIn = r.photos.map((p) => p.found); },
  });
  const linesOf = () => reads.flatMap((r) => (r?.lines ?? []).map((l) => l.text));
  const results: CardResult[] = [];
  for (const c of cards) {
    reads.length = 0;
    cacheable = showsCards(c.split);
    const started = Date.now();
    const photos = [await viaQueue(path.join(c.dir, c.front), "front")];
    if (c.back) photos.push(await viaQueue(path.join(c.dir, c.back), "back"));
    const items = await recognizer.recognize({ mode: "single", photos });
    const item = items.find((i) => i.kind === "card") ?? items[0];
    const read = readValues(item);
    if (args.showText) {
      console.log(`## ${c.id} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
      reads.forEach((r, i) => showText(i === 0 ? "front" : "back", r));
      console.log(`  read: ${JSON.stringify(read)}`);
      console.log(`  certainty: ${JSON.stringify(item?.evidence?.certainty ?? {})} confidence ${item?.confidence ?? 0}`);
      console.log(`  notes: ${item?.notes ?? ""}`);
    }
    const confidence = item?.confidence ?? 0;
    results.push({
      id: c.id, split: c.split, read, marks: markCard(read, c.answer),
      certainty: item?.evidence?.certainty ?? {}, confidence, filed: confidence >= REVIEW_THRESHOLD,
      holds: answerInText(c.answer, linesOf()), seconds: (Date.now() - started) / 1000,
    });
  }
  const scanResults: ScanResult[] = [];
  for (const sc of scans) {
    reads.length = 0;
    cacheable = showsCards(sc.split);
    const started = Date.now();
    // As the scan queue sends them: the stored photos through readForRecognition.
    const photos: RecognitionPhoto[] = [];
    for (const f of sc.photos) photos.push(await viaQueue(path.join(sc.dir, f), "source"));
    foundIn = [];
    const items = (await recognizer.recognize({ mode: "multi", photos })).filter((i) => i.kind === "card");
    const seconds = (Date.now() - started) / 1000;
    const values = items.map(readValues);
    const match = matchItems(sc.answers, values);
    sc.answers.forEach((answer, k) => {
      const at = match[k];
      const item = at == null ? undefined : items[at];
      const read = at == null ? {} : values[at];
      const confidence = item?.confidence ?? 0;
      results.push({
        id: `${sc.id}/${k + 1}`, split: sc.split, read, marks: markCard(read, answer),
        certainty: item?.evidence?.certainty ?? {}, confidence, filed: confidence >= REVIEW_THRESHOLD,
        // The reads of the whole scan: the text cannot be told apart per card.
        holds: answerInText(answer, linesOf()), seconds: seconds / sc.answers.length,
      });
    });
    const extras = items.filter((_, i) => !match.includes(i));
    scanResults.push({
      id: sc.id, split: sc.split, made: items.length, expected: sc.answers.length,
      missing: match.filter((m) => m == null).length, extra: extras.length,
      extraFiled: extras.filter((i) => i.confidence >= REVIEW_THRESHOLD).length, seconds,
      found: photos.map((_, i) => foundIn[i] ?? 0), photoCards: sc.photoCards ?? null,
    });
  }
  await closeTextReader();
  if (tempData) await rm(tempData, { recursive: true, force: true });

  const names = [...new Set([...results.map((r) => r.split), ...scanResults.map((s) => s.split)])];
  const parts = names.map((n) => ({ name: n, ...section(n, results.filter((r) => r.split === n), scanResults.filter((s) => s.split === n)) }));
  console.log(parts.map((p) => p.text).join("\n\n"));
  console.log(`\nnetwork calls: ${networkCalls}`);

  if (outPath) {
    const json = {
      networkCalls,
      skipped,
      cards: results.filter((r) => showsCards(r.split)),
      scans: scanResults.filter((r) => showsCards(r.split)),
      splits: parts.map((p) => ({ name: p.name, summary: p.summary, sure: p.sure, filed: p.filed, bar: p.bar, fullySure: p.fullySure, stats: p.stats })),
    };
    await writeFile(outPath, JSON.stringify(json, null, 2) + "\n");
  }
  if (networkCalls > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
