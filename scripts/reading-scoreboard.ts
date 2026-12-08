// All reading sets in one table. Run: npm run bench:all [-- --out result.json] [--verbose]
// Runs scripts/reading-bench.ts once per set, one after the other (the
// server is small: never two at once), and prints one table with a row per
// set and split. Sets: the default (tests/fixtures/real-cards), web,
// web-phone, owner-live and, when the folder exists, owner-exam, all under
// READING_BENCH_ROOT (default /agent/reading-bench).
// Needs the reader: OCR_PYTHON and OCR_MODELS_DIR, see /agent/reading-bench/READER.txt.
// Offline like the bench. Held back splits print totals only. Takes about
// 15 to 20 minutes on this server.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { formatTable, safetyTotals, type SplitStats, type TableRow } from "../src/lib/free/bench/table";

const ROOT = path.resolve(process.env.READING_BENCH_ROOT ?? "/agent/reading-bench");
const SETS: { name: string; dir: string | null }[] = [
  { name: "default", dir: null },
  { name: "web", dir: path.join(ROOT, "web") },
  { name: "web-phone", dir: path.join(ROOT, "web-phone") },
  { name: "owner-live", dir: path.join(ROOT, "owner-live") },
  { name: "owner-exam", dir: path.join(ROOT, "owner-exam") },
];

type BenchJson = { networkCalls: number; skipped?: number; splits: { name: string; stats: SplitStats }[] };

function runBench(setDir: string | null, out: string, verbose: boolean): Promise<void> {
  const args = ["tsx", "scripts/reading-bench.ts", "--out", out, ...(setDir ? ["--dir", setDir] : [])];
  const env = { ...process.env };
  delete env.READING_BENCH_DIR;
  delete env.READING_BENCH_CACHE; // timings must be real reads
  return new Promise((resolve, reject) => {
    const child = spawn("npx", args, { env, stdio: ["ignore", verbose ? "inherit" : "ignore", "inherit"] });
    child.on("error", reject);
    // The bench exits 1 when a network call was blocked; a failed BAR is only printed, not an exit code.
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`bench failed (exit ${code}) for ${setDir ?? "default"}`))));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf("--out");
  const outFile = outIdx >= 0 ? argv[outIdx + 1] : undefined;
  if (outIdx >= 0 && (!outFile || outFile.startsWith("--"))) throw new Error("--out needs a value");
  const verbose = argv.includes("--verbose");
  for (const a of argv) if (!["--out", "--verbose", outFile].includes(a)) throw new Error(`unknown option ${a}`);
  if (!process.env.OCR_PYTHON || !process.env.OCR_MODELS_DIR) {
    throw new Error("Set OCR_PYTHON and OCR_MODELS_DIR first (see /agent/reading-bench/READER.txt).");
  }

  const tmp = await mkdtemp(path.join(os.tmpdir(), "crd-scoreboard-"));
  const rows: TableRow[] = [];
  let skippedTotal = 0;
  const started = Date.now();
  try {
    for (const set of SETS) {
      if (set.dir && !existsSync(path.join(set.dir, "answers.json"))) {
        if (set.name === "owner-exam") continue; // not there yet
        throw new Error(`missing set folder ${set.dir}`);
      }
      const t0 = Date.now();
      const out = path.join(tmp, `${set.name}.json`);
      await runBench(set.dir, out, verbose);
      const json = JSON.parse(await readFile(out, "utf8")) as BenchJson;
      skippedTotal += json.skipped ?? 0;
      if (json.networkCalls > 0) throw new Error(`${set.name}: ${json.networkCalls} network calls`);
      for (const sp of json.splits) rows.push({ set: set.name, split: sp.name, stats: sp.stats });
      console.error(`${set.name} done in ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  const totals = safetyTotals(rows);
  console.log(formatTable(rows));
  console.log(`\nneeds truth, not scored (skipped): ${skippedTotal} entries`);
  console.log(`\nSAFETY BAR: ${totals.wrongSure} wrong sure fields, ${totals.wronglyFiled} wrongly filed cards (both must be 0): ${totals.wrongSure === 0 && totals.wronglyFiled === 0 ? "PASS" : "FAIL"}`);
  console.log(`total ${Math.round((Date.now() - started) / 1000)} s`);
  if (outFile) await writeFile(outFile, JSON.stringify({ made: new Date().toISOString(), rows }, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
