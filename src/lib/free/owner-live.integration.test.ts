import fs from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import {
  LIVE_MANY_RECORDING, LIVE_NEW_SINGLES, LIVE_SINGLES, liveManyPhotos, liveSingleFiles, liveSinglePhotos, updatingOcr, type MultiRecording, type RecordedOcr,
} from "../../../tests/helpers/ocr-fixture";
import { checkLiveMany, checkLiveSingle } from "../../../tests/helpers/owner-live";
import { findCardShapes } from "./find-cards";
import { createTextReader, pythonEngine, readerSettings, type OcrResult, type TextReader } from "./ocr";
import type { SidesResult } from "./pipeline";
import { FreeRecognizer } from "./recognizer";

/**
 * The owner's live scans of 2026-11-25 (owner scans 8 to 12) with the real
 * text reader. Skipped unless OCR_TEST_PYTHON points at a Python with
 * rapidocr, as in ocr.integration.test.ts:
 *
 *   OCR_TEST_PYTHON=/path/to/venv/bin/python npx vitest run src/lib/free/owner-live.integration.test.ts
 *
 * The scans go through the reading pipeline as the scan queue sends them
 * (the worker's card finder and straight cut, pipeline.ts). UPDATE_OCR=1
 * also records the reads (and the cards found in scan 8) for
 * owner-live.test.ts, which replays them with the finder's recorded
 * candidates (tests/fixtures/finder). No network: no catalog, no Wikidata.
 */
const PYTHON = process.env.OCR_TEST_PYTHON?.trim();
const engine = PYTHON ? pythonEngine({ ...readerSettings(), python: PYTHON }) : null;
const inner = engine ? createTextReader(engine) : null;

afterAll(async () => {
  await engine?.close();
});

function recording(): { reader: TextReader; reads: OcrResult[] } {
  const reads: OcrResult[] = [];
  return {
    reads,
    reader: {
      async read(image, options) {
        const read = await inner!.read(image, options);
        reads.push(read);
        return read;
      },
    },
  };
}

describe.skipIf(!inner)("real text reader: the owner's live scans of 2026-11-25", () => {
  for (const id of LIVE_SINGLES) {
    it(`${id}: one card, read as expected`, async () => {
      const { reader, reads } = recording();
      let sides: SidesResult | null = null;
      const items = await new FreeRecognizer({ reader, pictures: engine, lookup: async () => null, onSides: (r) => { sides = r; } })
        .recognize({ mode: "single", photos: await liveSinglePhotos(id) });
      if (updatingOcr) {
        const side = (as: "front" | "back") => (sides as SidesResult | null)?.sides.find((x) => x.sentAs === as)?.text ?? reads[0]!;
        const rec: RecordedOcr = { front: side("front"), back: side("back"), reads };
        fs.writeFileSync(liveSingleFiles(id).recording, `${JSON.stringify(rec, null, 1)}\n`);
      }
      checkLiveSingle(id, items);
    }, 180_000);
  }

  it("scan 8: three cards in three photos, fronts and backs mixed, give three items", async () => {
    const { reader, reads } = recording();
    let found: number[] = [];
    const items = await new FreeRecognizer({
      reader, pictures: engine, findShapes: findCardShapes, lookup: async () => null,
      onSides: (r) => { found = r.photos.map((p) => p.found); },
    }).recognize({ mode: "multi", photos: await liveManyPhotos() });
    expect(found).toEqual([3, 3, 3]);
    if (updatingOcr) {
      const rec: MultiRecording = { shapes: [], reads, found };
      fs.writeFileSync(LIVE_MANY_RECORDING, `${JSON.stringify(rec, null, 1)}\n`);
    }
    checkLiveMany(items);
  }, 600_000);
});

describe.skipIf(!inner)("real text reader: the owner's scans 14 to 16 (2026-12-07)", () => {
  // Only records the reader's text (UPDATE_OCR=1); what the rules make of it is measured by the bench.
  for (const id of LIVE_NEW_SINGLES) {
    it(`${id}: one card, read without error`, async () => {
      const { reader, reads } = recording();
      let sides: SidesResult | null = null;
      const items = await new FreeRecognizer({ reader, pictures: engine, lookup: async () => null, onSides: (r) => { sides = r; } })
        .recognize({ mode: "single", photos: await liveSinglePhotos(id) });
      expect(items).toHaveLength(1);
      if (updatingOcr) {
        const side = (as: "front" | "back") => (sides as SidesResult | null)?.sides.find((x) => x.sentAs === as)?.text ?? reads[0]!;
        const rec: RecordedOcr = { front: side("front"), back: side("back"), reads };
        fs.writeFileSync(liveSingleFiles(id).recording, `${JSON.stringify(rec, null, 1)}\n`);
      }
    }, 180_000);
  }
});
