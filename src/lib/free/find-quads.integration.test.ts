import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { chooseCards, CARD_RATIO } from "./find-quads";
import { readerSettings } from "./ocr";
import { WorkerClient } from "./ocr-worker";

/**
 * The new card finder with the real worker (OpenCV in the reader's Python).
 * Skipped unless OCR_TEST_PYTHON points at the reader's Python:
 *
 *   OCR_TEST_PYTHON=/path/to/venv/bin/python npx vitest run src/lib/free/find-quads.integration.test.ts
 *
 * Photos: the owner's in tests/fixtures/real-cards, and owner scan 13 when
 * the bench folder is on this machine (READING_BENCH_ROOT, default
 * /agent/reading-bench). Counts are the truth's photoCards.
 */
const PYTHON = process.env.OCR_TEST_PYTHON?.trim();
const settings = readerSettings();
const worker = PYTHON ? new WorkerClient({ command: PYTHON, args: ["-I", "-B", settings.worker], modelsDir: settings.modelsDir, threads: settings.threads, idleMs: 0 }) : null;
const REAL = path.join(process.cwd(), "tests", "fixtures", "real-cards");
const BENCH = path.resolve(process.env.READING_BENCH_ROOT ?? "/agent/reading-bench", "owner-live");

afterAll(async () => {
  await worker?.close();
});

const MANY: [string, number][] = [
  [path.join(REAL, "live8-0.jpg"), 3], [path.join(REAL, "live8-1.jpg"), 3], [path.join(REAL, "live8-2.jpg"), 3],
  [path.join(REAL, "multi-fronts.jpg"), 2], [path.join(REAL, "multi-backs.jpg"), 2],
  [path.join(BENCH, "scan13-0-source.jpg"), 5], [path.join(BENCH, "scan13-1-source.jpg"), 5],
];
const ONE = ["live9", "live10", "live11", "live12", "live14", "live15", "live16"]
  .flatMap((n) => [path.join(REAL, `${n}-front.jpg`), path.join(REAL, `${n}-back.jpg`)])
  .concat([path.join(REAL, "milacki-angled-front.jpg"), path.join(REAL, "milacki-angled-back.jpg")]);

function peakKb(pid: number | null): number {
  if (!pid) return 0;
  const m = fs.readFileSync(`/proc/${pid}/status`, "utf8").match(/VmHWM:\s+(\d+)/);
  return m ? Number(m[1]) : 0;
}

async function asPng(file: string): Promise<Buffer> {
  return sharp(fs.readFileSync(file)).rotate().png().toBuffer();
}

describe.skipIf(!worker)("real card finder", () => {
  it(
    "finds every card of the many-cards photos, nothing extra, under 2 s a photo",
    async () => {
      // Start the worker first (it loads its models), so only finds are timed.
      await worker!.find(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#202020" } }).png().toBuffer());
      for (const [file, want] of MANY) {
        if (!fs.existsSync(file)) continue;
        const png = await asPng(file);
        const t = performance.now();
        const choice = chooseCards(await worker!.find(png));
        const seconds = (performance.now() - t) / 1000;
        console.log(`${path.basename(file)}: ${choice.cards.length} of ${want} (${choice.cards.map((c) => c.how).join(",")}), ${seconds.toFixed(2)} s`);
        expect(choice.cards.length, path.basename(file)).toBe(want);
        expect(seconds).toBeLessThan(2);
      }
    },
    300_000,
  );

  it(
    "gives one card or the whole photo for one card photos, and the worker's memory stays small",
    async () => {
      await worker!.find(await asPng(ONE[0]!));
      const pid = worker!.workerPid();
      // Linux: "5" to clear_refs starts the peak count afresh (our own child).
      if (pid) fs.writeFileSync(`/proc/${pid}/clear_refs`, "5");
      const base = fs.readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)/);
      for (const file of ONE) {
        const choice = chooseCards(await worker!.find(await asPng(file)));
        expect(choice.cards.length, path.basename(file)).toBeLessThanOrEqual(1);
      }
      const growthMb = (peakKb(pid) - Number(base?.[1] ?? 0)) / 1024;
      console.log(`worker memory growth during finds: ${growthMb.toFixed(0)} MB`);
      expect(growthMb).toBeLessThan(150);
    },
    300_000,
  );

  it(
    "cuts a found card out straight, card shaped, at most 1600 px long",
    async () => {
      const png = await asPng(path.join(REAL, "multi-backs.jpg"));
      const choice = chooseCards(await worker!.find(png));
      for (const c of choice.cards) {
        const meta = await sharp(await worker!.warp(png, c.corners)).metadata();
        const ratio = Math.min(meta.width!, meta.height!) / Math.max(meta.width!, meta.height!);
        expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1600);
        expect(Math.abs(ratio - CARD_RATIO)).toBeLessThan(0.08);
      }
    },
    120_000,
  );

  it("refuses a cut whose corners are not numbers", async () => {
    const png = await asPng(path.join(REAL, "multi-backs.jpg"));
    await expect(worker!.warp(png, [[0, 0], [1, 0], [1, 1], [Number.NaN, 1]])).rejects.toThrow();
  });
});
