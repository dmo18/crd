import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { recordedFinder, replayPictures } from "../../../tests/helpers/ocr-fixture";
import type { RecognitionPhoto } from "@/lib/recognition/types";
import type { CardShape } from "./find-cards";
import { createTextReader, type OcrEngine, type OcrLine, type OcrResult, type ReadOptions, type WorkerRead } from "./ocr";
import { cutToBase, nameLineToReread, readSides, withMargin, type PipelineDeps } from "./pipeline";
import { FreeRecognizer } from "./recognizer";

/**
 * The reading pipeline (task 6 of the reading rebuild) with the finder's
 * recorded candidates (tests/fixtures/finder) and a fake reader. No Python.
 */

const at = (y: number, text: string, confidence = 0.98): OcrLine => ({ text, confidence, box: { x: 0.1, y, w: 0.6, h: 0.04 } });
const result = (lines: OcrLine[]): OcrResult => ({
  text: lines.map((l) => l.text).join("\n"), lines, confidence: 0.95,
  fix: { turn: 0, turnTrusted: true, card: null, cardTrusted: false, lines: [] },
});

const FRONT = result([at(0.8, "RAFAEL BELLIARD"), at(0.88, "BRAVES SHORTSTOP")]);
const BACK = result([
  at(0.05, "RAFAEL"), at(0.1, "BELLIARD"), at(0.2, "Born: Oct. 24, 1961 Pueblo Nuevo"), at(0.25, "Height 5' 6\" Weight 160 Bats Right"),
  at(0.4, "YEAR CLUB G AB R H HR RBI AVG"), at(0.45, "1991 Braves 149 353 36 88 0 27 .249"), at(0.9, "© 1991 LEAF, INC. PRINTED IN U.S.A."),
]);

async function photo(role: RecognitionPhoto["role"]): Promise<RecognitionPhoto> {
  const data = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#303030" } }).jpeg().toBuffer();
  return { role, data, width: 400, height: 300 };
}

/** A reader that answers by what it is asked: a cut card or a whole photo, in turn from the lists. */
function fakeRead(answers: OcrResult[]) {
  const calls: { options?: ReadOptions }[] = [];
  let n = 0;
  const read = async (_image: Buffer, options?: ReadOptions): Promise<OcrResult | null> => {
    calls.push({ options });
    const r = answers[n++] ?? result([]);
    options?.backIf?.(r);
    return r;
  };
  return { read, calls };
}

function deps(over: Partial<PipelineDeps> & Pick<PipelineDeps, "read" | "pictures">): PipelineDeps {
  return {
    findShapes: async () => [],
    tilt: async () => 0,
    clock: Date.now,
    fatal: () => false,
    ...over,
  };
}

describe("one card scans through the pipeline (plan D6a, D8)", () => {
  it("reads each photo whole as before, and the one card found also cut straight, adding to it (plan D6a)", async () => {
    // Owner scan 14: one card on the front photo, the back photo fills the frame.
    const pictures = replayPictures([recordedFinder("scan14-0-front"), recordedFinder("scan14-1-back")]);
    const reader = fakeRead([FRONT, result([at(0.05, "DONRUSS 1992")]), BACK]);
    const r = await readSides([await photo("front"), await photo("back")], "single", deps({ read: reader.read, pictures }));
    expect(r.photos.map((p) => p.found)).toEqual([1, 0]);
    expect(pictures.cuts).toHaveLength(1);
    expect(r.sides.map((s) => s.foundBy)).toEqual(["outline", "whole"]);
    expect(r.sides[0]!.corners).toEqual(pictures.cuts[0]);
    // The front: the whole photo as before (no passes), then the cut with the passes.
    expect(reader.calls[0]!.options).toEqual({ oneCard: true });
    expect(reader.calls[1]!.options).toMatchObject({ cut: true, strips: true });
    // The back, no card apart: the whole photo with its corners, and the passes on it.
    expect(reader.calls[2]!.options).toMatchObject({ oneCard: true, back: true, strips: true });
    expect(r.sides.map((s) => s.back)).toEqual([false, true]);
    // The cut's line the base lacks is added; the base's lines stay.
    expect(r.sides[0]!.text!.lines.map((l) => l.text)).toEqual(["RAFAEL BELLIARD", "BRAVES SHORTSTOP", "DONRUSS 1992"]);
    expect(r.swapped).toBe(false);
  });

  it("swaps the photos when the one sent as the front reads as the back", async () => {
    const pictures = replayPictures([recordedFinder("scan14-0-front"), recordedFinder("scan14-1-back")]);
    const reader = fakeRead([BACK, BACK, FRONT]);
    const items = await new FreeRecognizer({ reader: { read: async (i, o) => (await reader.read(i, o))! }, pictures, lookup: async () => null })
      .recognize({ mode: "single", photos: [await photo("front"), await photo("back")] });
    expect(items).toHaveLength(1);
    expect(items[0]!.swapped).toBe(true);
    // The card's front is the second photo, its back the first, which was cut straight along its corners.
    const fixes = items[0]!.fixes ?? [];
    expect(fixes.find((f) => f.role === "front")?.sourceIndex).toBe(1);
    const backFix = fixes.find((f) => f.role === "back")!;
    expect(backFix.sourceIndex).toBe(0);
    expect(backFix.corners).toEqual(pictures.cuts[0]);
  });

  it("a front sent twice is still the front twice, not a swap", async () => {
    const pictures = replayPictures([recordedFinder("scan14-0-front"), recordedFinder("scan14-1-back")]);
    const reader = fakeRead([FRONT, FRONT, FRONT]);
    const items = await new FreeRecognizer({ reader: { read: async (i, o) => (await reader.read(i, o))! }, pictures, lookup: async () => null })
      .recognize({ mode: "single", photos: [await photo("front"), await photo("back")] });
    expect(items[0]!.swapped).toBeUndefined();
    expect(items[0]!.evidence?.hold).toContain("front_twice");
  });
});

describe("many cards through the pipeline (plan D5)", () => {
  it("the old finder is asked only when the new one finds nothing", async () => {
    let asked = 0;
    const findShapes = async (): Promise<CardShape[]> => { asked++; return []; };
    const found = replayPictures([recordedFinder("scan13-0-source")]);
    await readSides([await photo("source")], "multi", deps({ read: fakeRead([]).read, pictures: found, findShapes }));
    expect(asked).toBe(0);
    const none = replayPictures([]);
    const r = await readSides([await photo("source")], "multi", deps({ read: fakeRead([]).read, pictures: none, findShapes }));
    expect(asked).toBe(1);
    expect(r.sides.map((s) => s.foundBy)).toEqual(["whole"]);
  });

  it("finds all five fronts of owner scan 13, each cut straight and read on its own", async () => {
    const pictures = replayPictures([recordedFinder("scan13-0-source")]);
    const reader = fakeRead([]);
    const r = await readSides([await photo("source")], "multi", deps({ read: reader.read, pictures }));
    expect(r.photos[0]!.found).toBe(5);
    expect(pictures.cuts).toHaveLength(5);
    expect(reader.calls.every((c) => c.options?.cut === true)).toBe(true);
    expect(r.budgetSeconds).toBe(75);
  });
});

describe("the time budget (plan D10)", () => {
  it("drops the optional passes last first once the side's share of the time is used", async () => {
    let now = 0;
    const pictures = replayPictures([recordedFinder("scan14-0-front"), recordedFinder("scan14-1-back")]);
    const asked: { read: number; ok: boolean }[] = [];
    // The reads take 2, 2 and 40 seconds of the fake clock and say so in their trace.
    const takes = [2, 2, 40];
    let n = 0;
    const read = async (_image: Buffer, options?: ReadOptions): Promise<OcrResult | null> => {
      const t = takes[n++]!;
      now += t * 1000;
      if (options?.allow) for (const pass of ["corners", "strips", "name"] as const) asked.push({ read: n, ok: options.allow(pass) });
      return { ...FRONT, trace: { passes: [{ pass: "whole", seconds: t, reads: 1, lines: 2 }], skipped: [], replaced: [] } };
    };
    await readSides([await photo("front"), await photo("back")], "single", deps({ read, pictures, clock: () => now }));
    // The front's cut (read 2): reads cost 2 seconds, everything fits in its share.
    expect(asked.filter((a) => a.read === 2).map((a) => a.ok)).toEqual([true, true, true]);
    // The back's read (read 3) took 40 seconds: 1 of the 45 is left and a corner pass costs 8, so it and every pass after it is dropped.
    expect(asked.filter((a) => a.read === 3).map((a) => a.ok)).toEqual([false, false, false]);
  });
});

describe("the name line pass (plan D9 pass 5)", () => {
  it("asks for a name read without its space, and never on a back", () => {
    expect(nameLineToReread(result([at(0.85, "GREGHARRIS", 1), at(0.92, "RED SOX PITCHER")]))).toEqual({ x: 0.1, y: 0.85, w: 0.6, h: 0.04 });
    expect(nameLineToReread(BACK)).toBeNull();
    expect(nameLineToReread(result([at(0.92, "RED SOX PITCHER")]))).toBeNull();
  });
});

describe("border strips (plan D9 pass 4)", () => {
  /** A worker that reads the whole card, then the top strip plain, the bottom strip, the top strip squeezed. */
  function engine(): OcrEngine {
    let n = 0;
    const line = (x0: number, x1: number, text: string, w: number, h: number) => ({
      text, score: 1, turned: false, box: [[x0 * w, h * 0.45], [x1 * w, h * 0.45], [x1 * w, h * 0.55], [x0 * w, h * 0.55]] as [number, number][],
    });
    return {
      async read(png: Buffer): Promise<WorkerRead> {
        const meta = await sharp(png).metadata();
        const w = meta.width ?? 1;
        const h = meta.height ?? 1;
        n++;
        const lines =
          n === 1 ? [line(0.1, 0.9, "RAFAEL BELLIARD", w, h)]
          : n === 2 ? [line(0.1, 0.14, "D", w, h), line(0.16, 0.6, "ONRUSS", w, h), line(0.7, 0.74, "2", w, h)]
          : n === 3 ? []
          // Squeezed: the maker word agrees with the plain strip's letters there; the year does not.
          : [line(0.1, 0.6, "DONRUSS", w, h), line(0.65, 0.9, "1991", w, h)];
        return { width: w, height: h, lines };
      },
      status: () => "ready",
      close: async () => undefined,
    };
  }

  it("adds the maker word both top strip reads agree on, and nothing either read alone", async () => {
    const card = await sharp({ create: { width: 700, height: 1000, channels: 3, background: "#f3ecd8" } }).png().toBuffer();
    const r = await createTextReader(engine()).read(card, { cut: true, strips: true });
    const strip = r.lines.filter((l) => l.pass === "strip").map((l) => l.text);
    expect(strip).toContain("DONRUSS");
    expect(strip).not.toContain("1991");
    // The plain read's piece "ONRUSS" alone is not added; the squeezed "1991" the plain read did not see is not either.
    expect(strip).not.toContain("ONRUSS");
    expect(r.trace?.replaced).toEqual([]);
    expect(r.trace?.passes.map((p) => p.pass)).toEqual(["whole", "strip"]);
    expect(r.lines.find((l) => l.text === "RAFAEL BELLIARD")?.pass).toBe("whole");
  });

  it("is not read when the time budget says no", async () => {
    const card = await sharp({ create: { width: 700, height: 1000, channels: 3, background: "#f3ecd8" } }).png().toBuffer();
    const r = await createTextReader(engine()).read(card, { cut: true, strips: true, allow: () => false });
    expect(r.lines.some((l) => l.pass === "strip")).toBe(false);
    expect(r.trace?.skipped).toEqual(["strips"]);
  });
});

describe("the straight cut (plan D6a)", () => {
  it("keeps a margin of 3 percent of the long side around the card, on the photo", () => {
    const c: [number, number][] = [[0.2, 0.1], [0.6, 0.1], [0.6, 0.66], [0.2, 0.66]];
    // A 1000 by 1000 photo: long side 560 pixels, margin 16.8.
    const m = withMargin(c, [1000, 1000]);
    expect(m[0]![0]).toBeCloseTo(0.2 - 0.0168);
    expect(m[0]![1]).toBeCloseTo(0.1 - 0.0168);
    expect(m[2]![0]).toBeCloseTo(0.6 + 0.0168);
    expect(withMargin([[0, 0], [0.5, 0], [0.5, 0.7], [0, 0.7]], [1000, 1000])[0]).toEqual([0, 0]);
  });

  it("places a line of the cut card on the base read's picture", () => {
    const corners: [number, number][] = [[0.2, 0.1], [0.6, 0.1], [0.6, 0.7], [0.2, 0.7]];
    const b = cutToBase({ x: 0, y: 0, w: 0.5, h: 0.1 }, { region: null, turn: 0 }, corners, { region: null, turn: 0 })!;
    expect(b.x).toBeCloseTo(0.2);
    expect(b.w).toBeCloseTo(0.2);
    expect(b.h).toBeCloseTo(0.06);
    // The base read cropped to the card's box: the line starts at its corner.
    const c = cutToBase({ x: 0, y: 0, w: 0.5, h: 0.1 }, { region: null, turn: 0 }, corners, { region: { x: 0.2, y: 0.1, w: 0.4, h: 0.6 }, turn: 0 })!;
    expect(c.x).toBeCloseTo(0);
    expect(c.w).toBeCloseTo(0.5);
  });
});
