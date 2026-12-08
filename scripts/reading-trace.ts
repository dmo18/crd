// Reading trace (tasks 5 and 6 of the reading rebuild).
// Run: npx tsx scripts/reading-trace.ts --photos <file> [<file> ...] --sheet <out.jpg>
//      [--record <folder>] [--old]
//  or: npx tsx scripts/reading-trace.ts --card <id> | --scan <id> [--sheet <out.jpg>] [--record <file>]
// --card / --scan: runs one tune card or tune scan of the bench sets through
// the whole reading pipeline (src/lib/free/pipeline.ts) as the scan queue
// does, and prints every stage: the finds per photo, then per side how it
// was found and cut, the turn and whether it is trusted, front or back and
// the signs for it, each reading pass with its seconds and what was dropped
// for time, and the text lines with the pass that read each. --sheet then
// draws every side as stored: cut straight and turned upright.
// For each photo: asks the reader worker for card outlines (job "find"),
// chooses the cards (src/lib/free/find-quads.ts), cuts each one out straight
// (job "warp") and draws everything on one picture sheet: the photo with the
// finds outlined (green: outline, blue: half of a double find, orange: cut
// by the edge, red: weak print patch) and the cut cards next to it.
// Prints per photo: cards found, seconds for the find, worker memory growth.
// --record <folder>: also writes the worker's candidates per photo as JSON
// (tests/fixtures/finder), so the normal tests replay them without the reader.
// --old: also prints what the old finder (find-cards.ts) finds.
// Tune sets only: a photo of a held back card or scan is refused.
// Needs the reader: OCR_PYTHON and OCR_MODELS_DIR, see /agent/reading-bench/READER.txt.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { chooseCards, type FinderChoice } from "../src/lib/free/find-quads";
import { findCardShapes, findSingleCard } from "../src/lib/free/find-cards";
import { closeTextReader, getPictureEngine, getTextReader, readerSettings } from "../src/lib/free/ocr";
import { WorkerClient } from "../src/lib/free/ocr-worker";
import { workerPhoto } from "../src/lib/free/cut-out";
import type { SidesResult } from "../src/lib/free/pipeline";
import { FreeRecognizer } from "../src/lib/free/recognizer";
import type { RecognitionPhoto } from "../src/lib/recognition/types";

const ROOT = path.resolve(process.env.READING_BENCH_ROOT ?? "/agent/reading-bench");
const THUMB = 520;
const CUT_H = 300;

function argList(name: string): string[] {
  const i = process.argv.indexOf(name);
  if (i < 0) return [];
  const out: string[] = [];
  for (let j = i + 1; j < process.argv.length && !process.argv[j]!.startsWith("--"); j++) out.push(process.argv[j]!);
  return out;
}

/** Every photo file of a held back card or scan, in every set folder that has answers. */
function heldBack(): Set<string> {
  const held = new Set<string>();
  const dirs = [path.resolve("tests/fixtures/real-cards"), ...(existsSync(ROOT) ? readdirSync(ROOT).map((d) => path.join(ROOT, d)) : [])];
  for (const dir of dirs) {
    const file = path.join(dir, "answers.json");
    if (!existsSync(file)) continue;
    const a = JSON.parse(readFileSync(file, "utf8")) as {
      cards?: { front: string; back?: string; split?: string }[];
      scans?: { photos: string[]; split?: string }[];
    };
    const exam = path.basename(dir) === "owner-exam";
    for (const c of a.cards ?? []) if (exam || c.split === "holdout") for (const f of [c.front, c.back]) if (f) held.add(path.resolve(dir, f));
    for (const s of a.scans ?? []) if (exam || s.split === "holdout") for (const f of s.photos) held.add(path.resolve(dir, f));
    // A folder for exam cards is held back as a whole, answers or not.
    if (exam) for (const f of readdirSync(dir)) held.add(path.resolve(dir, f));
  }
  return held;
}

function rssKb(pid: number | null, key: "VmRSS" | "VmHWM"): number {
  if (!pid) return 0;
  try {
    const m = readFileSync(`/proc/${pid}/status`, "utf8").match(new RegExp(`${key}:\\s+(\\d+)`));
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}

/** Starts the worker's peak memory count afresh (Linux: "5" to clear_refs), so the peak is this job's. */
function resetPeak(pid: number | null) {
  if (!pid) return;
  try {
    writeFileSync(`/proc/${pid}/clear_refs`, "5");
  } catch {
    // Without it the peak may be an older one; the growth shown is then too high, never too low.
  }
}

const COLOURS: Record<string, string> = { mask: "#00e000", split: "#3070ff", edge: "#ff9000", weak: "#ff2020" };

async function annotated(png: Buffer, choice: FinderChoice, w: number, h: number): Promise<Buffer> {
  const s = THUMB / Math.max(w, h);
  const tw = Math.round(w * s);
  const th = Math.round(h * s);
  const polys = choice.cards.map((c, i) => {
    const pts = c.corners.map(([x, y]) => `${(x * tw).toFixed(1)},${(y * th).toFixed(1)}`).join(" ");
    const [x0, y0] = c.corners[0]!;
    return `<polygon points="${pts}" fill="none" stroke="${COLOURS[c.how]}" stroke-width="3"/>` +
      `<text x="${(x0 * tw + 4).toFixed(1)}" y="${(y0 * th + 18).toFixed(1)}" font-size="18" font-family="sans-serif" fill="${COLOURS[c.how]}">${i + 1}</text>`;
  }).join("");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">${polys}</svg>`);
  return sharp(png).resize(tw, th).composite([{ input: svg }]).png().toBuffer();
}

async function labelled(img: Buffer, label: string): Promise<{ buf: Buffer; w: number; h: number }> {
  const meta = await sharp(img).metadata();
  const w = meta.width ?? 1;
  const h = (meta.height ?? 1) + 24;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24"><rect width="100%" height="100%" fill="#ffffff"/><text x="4" y="17" font-size="15" font-family="sans-serif" fill="#000000">${label.replace(/[<&>]/g, "")}</text></svg>`);
  const buf = await sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } })
    .composite([{ input: svg, top: 0, left: 0 }, { input: img, top: 24, left: 0 }]).png().toBuffer();
  return { buf, w, h };
}

type Entry = { dir: string; id: string; photos: string[]; split: string; scan: boolean };

/** A card or scan of the bench sets by id, with its split. */
function entry(id: string, scan: boolean): Entry | null {
  const dirs = [path.resolve("tests/fixtures/real-cards"), ...(existsSync(ROOT) ? readdirSync(ROOT).map((d) => path.join(ROOT, d)) : [])];
  for (const dir of dirs) {
    const file = path.join(dir, "answers.json");
    if (!existsSync(file)) continue;
    const a = JSON.parse(readFileSync(file, "utf8")) as {
      cards?: { id: string; front: string; back?: string; split?: string }[];
      scans?: { id: string; photos: string[]; split?: string }[];
    };
    const exam = path.basename(dir) === "owner-exam";
    if (scan) {
      const s = a.scans?.find((x) => x.id === id);
      if (s) return { dir, id, photos: s.photos, split: exam ? "exam" : s.split ?? "tune", scan };
    } else {
      const c = a.cards?.find((x) => x.id === id);
      if (c) return { dir, id, photos: [c.front, ...(c.back ? [c.back] : [])], split: exam ? "exam" : c.split ?? "tune", scan };
    }
  }
  return null;
}

/** One card or scan through the whole pipeline, every stage printed. */
async function traceOne(id: string, scan: boolean, sheet: string | undefined) {
  const e = entry(id, scan);
  if (!e) {
    console.error(`No ${scan ? "scan" : "card"} with the id ${id}.`);
    process.exit(2);
  }
  if (e.split === "holdout" || e.split === "exam") {
    console.error("Refused: this is a held back card. The trace is for tune sets only.");
    process.exit(2);
  }
  const photos: RecognitionPhoto[] = [];
  for (const [i, f] of e.photos.entries()) {
    const data = await readFile(path.join(e.dir, f));
    const meta = await sharp(data).metadata();
    photos.push({ role: scan ? "source" : i === 0 ? "front" : "back", data, width: meta.width ?? 0, height: meta.height ?? 0 });
  }
  let record: SidesResult | null = null;
  const reads: unknown[] = [];
  const base = getTextReader();
  const reader = { read: async (image: Buffer, options?: Parameters<typeof base.read>[1]) => { const r = await base.read(image, options); reads.push(r); return r; } };
  const recognizer = new FreeRecognizer({ reader, findShapes: findCardShapes, pictures: getPictureEngine(), lookup: async () => null, onSides: (r) => { record = r; } });
  const t0 = performance.now();
  const items = await recognizer.recognize({ mode: scan ? "multi" : "single", photos });
  const total = (performance.now() - t0) / 1000;
  const r = record as SidesResult | null;
  if (!r) throw new Error("The pipeline gave no record.");
  console.log(`# ${e.id} (${e.split}), ${e.photos.length} photo(s), ${total.toFixed(1)} s in all, reading budget ${r.budgetSeconds} s`);
  for (const p of r.photos) {
    console.log(`photo ${p.photo + 1} ${e.photos[p.photo]}: find ${p.seconds.toFixed(2)} s, ${p.finder === "none" ? (p.fillsPhoto ? "no card apart (fills the photo)" : "nothing found") : `${p.found} found by the ${p.finder} finder${p.how.length ? ` (${p.how.join(",")})` : ""}`}`);
  }
  if (r.swapped) console.log("front and back photos swapped: the front photo reads as the back (plan D8)");
  for (const [k, s] of r.sides.entries()) {
    const corners = s.corners ? s.corners.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(" ") : "none";
    console.log(`\n## side ${k + 1}: photo ${s.photo + 1}${s.sentAs ? ` sent as ${s.sentAs}` : ""}, found by ${s.foundBy}${s.how ? ` (${s.how})` : ""}, corners ${corners}`);
    console.log(`  cut ${s.seconds.cut.toFixed(2)} s, read ${s.seconds.read.toFixed(2)} s; turn ${s.turn} ${s.turnTrusted ? "trusted" : "not trusted"}; ${s.back ? "back" : "front"} (signs: ${s.signs.join(", ") || "none"})`);
    for (const p of s.text?.trace?.passes ?? []) console.log(`  pass ${p.pass}: ${p.reads} read(s), ${p.seconds.toFixed(2)} s, ${p.lines} line(s) kept from it`);
    if (s.baseComplete) console.log("  base reads already held player, year, brand and number, each sure: optional passes skipped");
    if (s.cutDropped) console.log("  straight cut not read: it would not end before the hard stop");
    if (s.skipped.length) console.log(`  dropped${s.baseComplete ? "" : " for time"}: ${s.skipped.join(", ")}`);
    for (const x of s.text?.trace?.replaced ?? []) console.log(`  replaced by ${x.pass}: "${x.was}" -> "${x.now}"`);
    for (const l of s.text?.lines ?? []) console.log(`  [${l.pass ?? "?"}] ${l.confidence.toFixed(2)} ${l.text}`);
  }
  console.log("\n## items");
  for (const it of items) {
    console.log(`  ${JSON.stringify({ player: it.player, year: it.year, brand: it.brand, setName: it.setName, cardNumber: it.cardNumber, team: it.team, sport: it.sport, confidence: it.confidence })}`);
    console.log(`  certainty ${JSON.stringify(it.evidence?.certainty ?? {})} hold ${JSON.stringify(it.evidence?.hold ?? [])}`);
  }
  // --record <file>: the reads as the replay tests use them (tests/fixtures/real-cards/<id>.ocr.json).
  const out = argList("--record")[0];
  if (out) {
    // One card: each side's text as read (the whole photo with the cut's lines added), and every read in order for the replay.
    const side = (as: "front" | "back") => r.sides.find((x) => x.sentAs === as)?.text ?? null;
    const rec = scan ? { shapes: [], reads, found: r.photos.map((p) => p.found) } : { front: side("front"), back: side("back"), reads };
    await writeFile(out, `${JSON.stringify(rec, null, 1)}\n`);
    console.log(`reads recorded: ${out}`);
  }
  if (sheet) {
    // Every side as it is stored: cut straight (or the whole photo), turned only when the turn is trusted.
    const tiles: { buf: Buffer; w: number; h: number }[] = [];
    for (const [k, s] of r.sides.entries()) {
      const data = photos[s.photo]!.data;
      let png = s.corners ? await getPictureEngine().warp(await workerPhoto(data), s.corners) : await sharp(data).rotate().png().toBuffer();
      if (s.turnTrusted && s.turn) png = await sharp(png).rotate(s.turn).png().toBuffer();
      tiles.push(await labelled(await sharp(png).resize({ height: CUT_H }).png().toBuffer(), `${k + 1} ${s.back ? "back" : "front"} turn ${s.turn}${s.turnTrusted ? "" : "?"}`));
    }
    await writeSheet([tiles], sheet);
  }
  await closeTextReader();
}

async function writeSheet(rows: { buf: Buffer; w: number; h: number }[][], sheet: string) {
  const gap = 8;
  const width = Math.max(...rows.map((r) => r.reduce((n, x) => n + x.w + gap, gap)));
  const height = rows.reduce((n, r) => n + Math.max(...r.map((x) => x.h)) + gap, gap);
  const layers: OverlayOptions[] = [];
  let top = gap;
  for (const r of rows) {
    let left = gap;
    for (const x of r) {
      layers.push({ input: x.buf, top, left });
      left += x.w + gap;
    }
    top += Math.max(...r.map((x) => x.h)) + gap;
  }
  await sharp({ create: { width, height, channels: 3, background: "#808080" } }).composite(layers).jpeg({ quality: 85 }).toFile(sheet);
  console.log(`sheet written: ${sheet}`);
}

async function main() {
  const one = argList("--card")[0] ?? argList("--scan")[0];
  if (one) return traceOne(one, argList("--scan").length > 0, argList("--sheet")[0]);
  const photos = argList("--photos").map((p) => path.resolve(p));
  const sheet = argList("--sheet")[0];
  const record = argList("--record")[0];
  const old = process.argv.includes("--old");
  if (photos.length === 0 || !sheet) {
    console.error("Use: --photos <file> [...] --sheet <out.jpg> [--record <folder>] [--old]");
    process.exit(2);
  }
  const held = heldBack();
  const refused = photos.filter((p) => held.has(p));
  if (refused.length) {
    console.error(`Refused: ${refused.length} photo(s) of held back cards. The trace is for tune sets only.`);
    process.exit(2);
  }
  const s = readerSettings();
  const worker = new WorkerClient({ command: s.python, args: ["-I", "-B", s.worker], modelsDir: s.modelsDir, threads: s.threads, idleMs: 0 });
  // Start the worker (it loads its models) so memory is measured from a ready worker.
  await worker.find(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#202020" } }).png().toBuffer());
  const rows: { buf: Buffer; w: number; h: number }[][] = [];
  let worstGrowth = 0;
  try {
    if (record) await mkdir(record, { recursive: true });
    for (const file of photos) {
      const png = await sharp(await readFile(file)).rotate().png().toBuffer();
      resetPeak(worker.workerPid());
      const before = rssKb(worker.workerPid(), "VmRSS");
      const t0 = performance.now();
      const raw = await worker.find(png);
      const seconds = (performance.now() - t0) / 1000;
      const growth = (rssKb(worker.workerPid(), "VmHWM") - before) / 1024;
      worstGrowth = Math.max(worstGrowth, growth);
      const choice = chooseCards(raw);
      const how = choice.cards.map((c) => c.how).join(",");
      let oldText = "";
      if (old) {
        const many = (await findCardShapes(png)).length;
        const one = await findSingleCard(png);
        oldText = `, old finder ${many} (many) / ${one ? "1" : "0"} (one card)`;
      }
      console.log(`${path.basename(file)}: ${choice.fillsPhoto ? "fills the photo" : `${choice.cards.length} found (${how})`}, ${seconds.toFixed(2)} s find, worker peak growth ${growth.toFixed(0)} MB${oldText}`);
      if (record) {
        const name = path.basename(file).replace(/\.[a-z]+$/i, "");
        await writeFile(path.join(record, `${name}.json`), `${JSON.stringify({ photo: path.basename(file), raw })}\n`);
      }
      const row = [await labelled(await annotated(png, choice, raw.width, raw.height), path.basename(file))];
      for (const [i, c] of choice.cards.entries()) {
        const cut = await worker.warp(png, c.corners);
        const small = await sharp(cut).resize({ height: CUT_H }).png().toBuffer();
        row.push(await labelled(small, `${i + 1} ${c.how}`));
      }
      rows.push(row);
    }
  } finally {
    await worker.close();
  }
  console.log(`worst worker memory growth during a find: ${worstGrowth.toFixed(0)} MB`);
  await writeSheet(rows, sheet);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
