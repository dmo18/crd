import { describe, expect, it } from "vitest";
import {
  LIVE_NEW_SINGLES, LIVE_SINGLES, liveFinderNames, liveManyPhotos, liveSinglePhotos, recordedFinder, recordedLiveMany, recordedLiveSingle, replayPictures,
} from "../../../tests/helpers/ocr-fixture";
import { checkLiveMany, checkLiveSingle } from "../../../tests/helpers/owner-live";
import { looksLikeBack, repeatedSides, type SideRead } from "./multi";
import type { OcrResult, ReadOptions, TextReader } from "./ocr";
import { answerInText } from "./bench/score";
import { FreeRecognizer } from "./recognizer";

/**
 * The owner's live scans of 2026-11-25 (owner scans 8 to 12), replayed from
 * the real reader's recorded output (tests/fixtures/real-cards/live*.ocr.json,
 * made by owner-live.integration.test.ts with UPDATE_OCR=1) through the
 * reading pipeline, with the card finder's recorded candidates
 * (tests/fixtures/finder). No Python, no network, no catalog, no Wikidata.
 */

/** Gives the recorded reads in the order they were made, asking backIf as the real reader does. */
function replay(reads: (OcrResult | null)[]): TextReader {
  let n = 0;
  return {
    async read(_image: Buffer, options?: ReadOptions): Promise<OcrResult> {
      const r = reads[n++] ?? { text: "", lines: [], confidence: 0 };
      options?.backIf?.(r);
      return r;
    },
  };
}

describe("the owner's live one card scans, recorded", () => {
  for (const id of LIVE_SINGLES) {
    it(`${id}: read as expected`, async () => {
      const { front, back, reads } = recordedLiveSingle(id);
      const pictures = replayPictures(liveFinderNames(id).map(recordedFinder));
      const items = await new FreeRecognizer({ reader: replay(reads ?? [front, back]), pictures, lookup: async () => null })
        .recognize({ mode: "single", photos: await liveSinglePhotos(id) });
      checkLiveSingle(id, items);
    });
  }
});

describe("the owner's many-cards scan 8, recorded", () => {
  const rec = recordedLiveMany();

  it("finds the three cards in each photo, and nothing else (no notebook, no keyboard)", () => {
    expect(rec.found).toEqual([3, 3, 3]);
  });

  it("knows the same side photographed twice: the fronts of Milacki and Mills, the back of Hardaway", () => {
    let k = 0;
    const sides: SideRead[] = (rec.found ?? []).flatMap((n, photo) => Array.from({ length: n }, () => {
      const text = rec.reads[k++];
      return { photo, text, back: looksLikeBack(text) };
    }));
    const again = repeatedSides(sides);
    expect(again.size).toBe(3);
    for (const [dropped, kept] of again) {
      expect(sides[dropped].back).toBe(sides[kept].back);
      expect(sides[dropped].photo).not.toBe(sides[kept].photo);
    }
  });

  it("gives exactly three items, each with its front and back and nothing wrong", async () => {
    const photos = await liveManyPhotos();
    const items = await new FreeRecognizer({
      reader: replay(rec.reads),
      pictures: replayPictures(liveFinderNames("live8").map(recordedFinder)),
      findShapes: async () => [],
      lookup: async () => null,
    }).recognize({ mode: "multi", photos });
    checkLiveMany(items);
  });
});

describe("the owner's scans 14 to 16, recorded reader text", () => {
  // The truth is in the bench set (owner-live answers.json); here only what the reader's text holds.
  const WANT: Record<(typeof LIVE_NEW_SINGLES)[number], { player: string; number: string }> = {
    live14: { player: "Rafael Belliard", number: "107" },
    live15: { player: "Greg Harris", number: "113" },
    live16: { player: "Michael Jordan", number: "30" },
  };
  for (const id of LIVE_NEW_SINGLES) {
    it(`${id}: the text of both sides holds the surname and the number`, () => {
      const { front, back } = recordedLiveSingle(id);
      const lines = [...front.lines, ...back.lines].map((l) => l.text);
      const held = answerInText({ sport: null, year: null, brand: null, setName: null, team: null, cardNumber: WANT[id].number, player: WANT[id].player }, lines);
      expect(held).toEqual({ surname: true, number: true, maker: true });
      expect(front.lines.length).toBeGreaterThan(0);
      expect(back.lines.length).toBeGreaterThan(0);
    });
  }
});
