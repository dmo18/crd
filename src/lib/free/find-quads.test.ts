import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { chooseCards, FinderRawSchema, orderCorners, overlapArea, type FinderCandidate, type FinderRaw } from "./find-quads";
import { WorkerClient } from "./ocr-worker";

/**
 * The new card finder's choosing half, replayed on candidates the real
 * worker recorded (tests/fixtures/finder, written by
 * `scripts/reading-trace.ts --record`), so no reader is needed here.
 * Expected counts are the truth's photoCards (owner-live answers.json:
 * scan 8 and its re-upload 3, 3, 3; scan 13 5, 5) and two cards in each
 * multi fixture photo (counted by eye). The other photos are one card
 * scans: one card or "fills the photo", never two.
 */

const DIR = path.join(process.cwd(), "tests", "fixtures", "finder");
const MANY: Record<string, number> = {
  "scan8-0-source": 3, "scan8-1-source": 3, "scan8-2-source": 3,
  "scan8again-0-source": 3, "scan8again-1-source": 3, "scan8again-2-source": 3,
  "scan13-0-source": 5, "scan13-1-source": 5,
  "multi-fronts": 2, "multi-backs": 2,
};

function fixtures(): { name: string; raw: FinderRaw }[] {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort().map((f) => ({
    name: f.replace(/\.json$/, ""),
    raw: FinderRawSchema.parse((JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) as { raw: unknown }).raw),
  }));
}

function cand(corners: [number, number][], over: Partial<FinderCandidate> = {}): FinderCandidate {
  return { mask: "otsu", corners, quad: null, area: 0, fill: 0.97, ratio: 0.714, edge: false, edgeRun: 0, ...over };
}

/** An upright rectangle as a candidate in a square photo of 1000 px, area and ratio filled in. */
function box(x: number, y: number, w: number, h: number, over: Partial<FinderCandidate> = {}): FinderCandidate {
  return cand([[x, y + h], [x, y], [x + w, y], [x + w, y + h]], { area: w * h, ratio: Math.min(w, h) / Math.max(w, h), ...over });
}

function photo(finds: FinderCandidate[], cells = 1): FinderRaw {
  return { width: 1000, height: 1000, finds, grid: { cols: 8, rows: 8, cells: Array(64).fill(cells) } };
}

describe("card finder on recorded candidates", () => {
  const all = fixtures();

  it("has the recorded photos", () => {
    for (const name of Object.keys(MANY)) expect(all.some((f) => f.name === name), name).toBe(true);
    expect(all.length).toBeGreaterThanOrEqual(20);
  });

  it("finds every card of the many-cards photos, nothing extra", () => {
    for (const { name, raw } of all) {
      if (!(name in MANY)) continue;
      const choice = chooseCards(raw);
      expect(choice.cards.length, name).toBe(MANY[name]);
    }
  });

  it("finds at least 9 of the 10 sides of owner scan 13 without the print patch step", () => {
    const strong = ["scan13-0-source", "scan13-1-source"]
      .map((n) => chooseCards(all.find((f) => f.name === n)!.raw).cards.filter((c) => c.how !== "weak").length);
    expect(strong[0]! + strong[1]!).toBeGreaterThanOrEqual(9);
  });

  it("gives one card or the whole photo for one card photos, never two", () => {
    for (const { name, raw } of all) {
      if (name in MANY) continue;
      const choice = chooseCards(raw);
      expect(choice.cards.length, name).toBeLessThanOrEqual(1);
      expect(choice.fillsPhoto, name).toBe(choice.cards.length === 0);
    }
  });

  it("gives the same cards in the same order every time", () => {
    for (const { raw } of all) expect(chooseCards(structuredClone(raw))).toEqual(chooseCards(raw));
  });

  it("returns four corners per card, top side first, turning clockwise", () => {
    for (const { raw } of all) {
      for (const c of chooseCards(raw).cards) {
        expect(c.corners).toHaveLength(4);
        const [a, b, , d] = c.corners;
        // The first side is the top one and runs left to right.
        expect(b![0]).toBeGreaterThanOrEqual(a![0]);
        expect(d![1]).toBeGreaterThan(a![1]);
      }
    }
  });
});

describe("card finder rules", () => {
  it("finds no card in a photo with no card shaped outline: the photo is the card", () => {
    expect(chooseCards(photo([]))).toEqual({ cards: [], fillsPhoto: true, middle: 0 });
    // A long thin strip and a blob that does not fill its rectangle.
    expect(chooseCards(photo([box(0.1, 0.1, 0.8, 0.1), box(0.2, 0.3, 0.3, 0.42, { fill: 0.6 })])).fillsPhoto).toBe(true);
  });

  it("drops the photo itself and print too small to be a card", () => {
    const choice = chooseCards(photo([box(0, 0, 1, 0.97, { ratio: 0.72 }), box(0.4, 0.4, 0.05, 0.07)]));
    expect(choice.fillsPhoto).toBe(true);
  });

  it("keeps cards of about the same size and drops a find far from the middle size", () => {
    const cards = [box(0.05, 0.05, 0.2, 0.28), box(0.3, 0.05, 0.2, 0.28), box(0.55, 0.05, 0.2, 0.28), box(0.1, 0.6, 0.06, 0.084)];
    expect(chooseCards(photo(cards)).cards).toHaveLength(3);
  });

  it("splits a find twice the middle size into two cards", () => {
    // Two cards side by side, long sides touching: 0.4 by 0.28 (ratio 0.7, area 2x).
    const cards = [box(0.05, 0.05, 0.2, 0.28), box(0.3, 0.05, 0.2, 0.28), box(0.05, 0.5, 0.4, 0.28, { ratio: 0.7 })];
    const choice = chooseCards(photo(cards));
    expect(choice.cards).toHaveLength(4);
    expect(choice.cards.filter((c) => c.how === "split")).toHaveLength(2);
  });

  it("keeps the better of two finds that overlap: one card seen by two masks", () => {
    const cards = [box(0.1, 0.1, 0.2, 0.28), box(0.11, 0.1, 0.2, 0.28, { mask: "level120", fill: 0.9 }), box(0.5, 0.1, 0.2, 0.28)];
    expect(chooseCards(photo(cards)).cards).toHaveLength(2);
  });

  it("takes the card, not the picture frame printed on it", () => {
    const outer = box(0.2, 0.1, 0.5, 0.7);
    const inner = box(0.25, 0.15, 0.4, 0.56, { mask: "edges30" });
    const choice = chooseCards(photo([inner, inner, inner, outer]));
    expect(choice.cards).toHaveLength(1);
    expect(choice.cards[0]!.area).toBeCloseTo(0.35, 3);
  });

  it("keeps a card cut by the photo's edge when the rest fits beyond it", () => {
    const whole = [box(0.1, 0.1, 0.2, 0.28), box(0.4, 0.1, 0.2, 0.28)];
    const cut = box(0.86, 0.5, 0.14, 0.28, { edge: true, edgeRun: 0.2 });
    const choice = chooseCards(photo([...whole, cut]));
    expect(choice.cards.map((c) => c.how).sort()).toEqual(["edge", "mask", "mask"]);
  });

  it("finds a borderless card as a patch of print of the other cards' size (weak)", () => {
    const cards = [box(0.05, 0.05, 0.25, 0.35), box(0.7, 0.05, 0.25, 0.35)];
    const raw = photo(cards);
    // Print in the cells x 3..4, y 4..6 (0.25 by 0.375 of the photo): no card explains it.
    raw.grid.cells = raw.grid.cells.map((_, i) => {
      const r = Math.floor(i / 8);
      const c = i % 8;
      return c >= 3 && c <= 4 && r >= 4 && r <= 6 ? 30 : 2;
    });
    const choice = chooseCards(raw);
    expect(choice.cards).toHaveLength(3);
    expect(choice.cards.filter((c) => c.how === "weak")).toHaveLength(1);
    // A patch at the photo's edge shows no true size: not used.
    raw.grid.cells = raw.grid.cells.map((_, i) => (i % 8 >= 6 && Math.floor(i / 8) >= 5 ? 30 : 2));
    expect(chooseCards(raw).cards.filter((c) => c.how === "weak")).toHaveLength(0);
  });
});

describe("finder geometry", () => {
  it("measures the overlap of two turned rectangles", () => {
    const a: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const b: [number, number][] = [[5, 5], [15, 5], [15, 15], [5, 15]];
    expect(overlapArea(a, b)).toBeCloseTo(25);
    expect(overlapArea(a, [[20, 20], [30, 20], [30, 30], [20, 30]])).toBe(0);
    expect(overlapArea(a, [...b].reverse() as [number, number][])).toBeCloseTo(25);
  });

  it("orders corners from the top left, clockwise, whatever order they come in", () => {
    const want = [[0, 0], [4, 0], [4, 6], [0, 6]];
    expect(orderCorners([[4, 6], [0, 0], [0, 6], [4, 0]])).toEqual(want);
    expect(orderCorners([[0, 6], [4, 6], [4, 0], [0, 0]])).toEqual(want);
  });
});

describe("worker client: find and cut jobs", () => {
  const FAKE = path.join(process.cwd(), "tests", "helpers", "fake-ocr-worker.mjs");
  const clients: WorkerClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) await c.close();
  });
  const client = () => {
    const c = new WorkerClient({ command: process.execPath, args: [FAKE, "ok"], startTimeoutMs: 10_000, jobTimeoutMs: 5_000 });
    clients.push(c);
    return c;
  };
  const png = () => sharp({ create: { width: 300, height: 200, channels: 3, background: "#203040" } }).png().toBuffer();

  it("returns checked candidates for a find job", async () => {
    const raw = await client().find(await png());
    expect(raw.width).toBe(300);
    expect(raw.finds).toHaveLength(1);
    expect(chooseCards(raw).cards).toHaveLength(1);
  });

  it("returns the cut picture and removes its file from the job folder", async () => {
    const c = client();
    const cut = await c.warp(await png(), [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]);
    expect((await sharp(cut).metadata()).width).toBe(300);
    expect(fs.readdirSync(c.jobFolder()!)).toEqual([]);
  });

  it("refuses a cut without four corners before asking the worker", async () => {
    await expect(client().warp(await png(), [[0, 0], [1, 0], [1, 1]])).rejects.toThrow();
  });

  it("still reads text between picture jobs", async () => {
    const c = client();
    await c.find(await png());
    const read = await c.read(await png());
    expect(read.lines[0]!.text).toBe("size 300x200");
  });
});
