// Reading trace, finder part (task 5 of the reading rebuild).
// Run: npx tsx scripts/reading-trace.ts --photos <file> [<file> ...] --sheet <out.jpg>
//      [--record <folder>] [--old]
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
import { readerSettings } from "../src/lib/free/ocr";
import { WorkerClient } from "../src/lib/free/ocr-worker";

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

async function main() {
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

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
