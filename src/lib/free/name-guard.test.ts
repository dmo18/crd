import { describe, expect, it } from "vitest";
import { REVIEW_THRESHOLD, type RecognitionPhoto } from "@/lib/recognition/types";
import { LIVE_NEW_SINGLES, liveSinglePhotos, recordedLiveSingle } from "../../../tests/helpers/ocr-fixture";
import type { OcrResult, ReadOptions, TextReader } from "./ocr";
import { FreeRecognizer, sideShowsSurname, surnameOf, surnameOnBothSides } from "./recognizer";
import type { PlayerFacts } from "./wikidata";

/**
 * The filing guard (PLAN reading rebuild, task 3; D3 and D4 in their smallest
 * form): a card files by itself only when the player's surname is read on
 * the front and on the back, and the outside player lookup adds nothing.
 */

function side(text: string): OcrResult {
  const lines = text.split("\n").filter(Boolean).map((t, i) => ({ text: t, confidence: 0.95, box: { x: 0.05, y: 0.05 + i * 0.06, w: 0.9, h: 0.05 } }));
  return { text, lines, confidence: lines.length ? 0.95 : 0 };
}

/** A fake reader that answers per photo, keyed by the photo's first byte. */
function reader(texts: Record<number, string>): TextReader {
  return { async read(image: Buffer): Promise<OcrResult> { return side(texts[image[0]] ?? ""); } };
}
const photo = (id: number, role: RecognitionPhoto["role"]): RecognitionPhoto => ({ role, data: Buffer.from([id, 0, 0]), width: 1000, height: 1400 });

/** Gives the recorded reads in the order they were made. */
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

// A made-up 1990 Score card, not a key card: maker and year on the front,
// name on both sides, number, copyright line and stat table on the back.
const FRONT = "1990 SCORE\nJOHN SAMPLEMAN\nCUBS PITCHER";
const BACK = [
  "512",
  "NO. 512",
  "JOHN SAMPLEMAN",
  "PITCHER",
  "HEIGHT 6-2 WEIGHT 190 BATS RIGHT THROWS RIGHT",
  "YEAR CLUB W L ERA G IP SO",
  "1987 CUBS 5 7 3.90 30 120 88",
  "1988 CUBS 9 8 3.51 32 180 121",
  "1989 CUBS 12 9 3.20 33 201 140",
  "John led the staff in strikeouts in 1989.",
  "© 1990 SCORE",
].join("\n");
const FRONT_NO_NAME = "1990 SCORE\nCUBS PITCHER";

async function single(front: string, back: string | null, lookup: (name: string) => Promise<PlayerFacts | null> = async () => null) {
  const photos = back === null ? [photo(1, "front")] : [photo(1, "front"), photo(2, "back")];
  const r = new FreeRecognizer({ reader: reader({ 1: front, 2: back ?? "" }), lookup });
  return (await r.recognize({ mode: "single", photos }))[0];
}

const facts: PlayerFacts = {
  name: "John Sampleman", wikidataId: "Q1", description: "American baseball player", sports: ["baseball"],
  teams: ["Chicago Cubs"], careerStart: 1987, careerEnd: 1995, hallOfFame: false, birthYear: 1964,
};

describe("the surname rule", () => {
  it("takes the last word, in capitals, without punctuation, accents or a suffix", () => {
    expect(surnameOf("Greg Harris")).toBe("HARRIS");
    expect(surnameOf("Ken Griffey Jr.")).toBe("GRIFFEY");
    expect(surnameOf("Ronald Acuña Jr")).toBe("ACUNA");
    expect(surnameOf("Cal Ripken Sr.")).toBe("RIPKEN");
    expect(surnameOf("John Smith II")).toBe("SMITH");
    expect(surnameOf("John Smith III")).toBe("SMITH");
    expect(surnameOf("Paul O'Neill")).toBe("ONEILL");
    expect(surnameOf(null)).toBeNull();
    expect(surnameOf("Jr.")).toBeNull();
    // A stored name split at a comma.
    expect(surnameOf("Griffey,Jr.")).toBe("GRIFFEY");
    expect(surnameOf("Smith-Jones")).toBe("SMITHJONES");
  });

  it("GREGHARRIS ends with HARRIS: a name read without its space counts", () => {
    expect(sideShowsSurname(side("GREGHARRIS\nRED SOX·PITCHER"), "HARRIS")).toBe(true);
    expect(sideShowsSurname(side("MICHAELJORDAN"), "JORDAN")).toBe(true);
  });

  it("finds the surname as the last word of a name on one line, ignoring case, accents and punctuation", () => {
    expect(sideShowsSurname(side("Ronald Acuña Jr."), "ACUNA")).toBe(true);
    expect(sideShowsSurname(side("PAUL O'NEILL"), "ONEILL")).toBe(true);
    expect(sideShowsSurname(side("harris"), "HARRIS")).toBe(true);
    expect(sideShowsSurname(side("KEN GRIFFEY, JR. 30"), "GRIFFEY")).toBe(true);
    // Not the start or the middle of a word, and not split over two lines.
    expect(sideShowsSurname(side("HARRISON"), "HARRIS")).toBe(false);
    expect(sideShowsSurname(side("HAR\nRIS"), "HARRIS")).toBe(false);
    expect(sideShowsSurname(null, "HARRIS")).toBe(false);
  });

  it("refuses a word that another word of the name follows on its line: GREG ALLEN HARRIS shows HARRIS, not ALLEN", () => {
    expect(sideShowsSurname(side("GREG ALLEN HARRIS"), "ALLEN")).toBe(false);
    expect(sideShowsSurname(side("GREG ALLEN HARRIS"), "HARRIS")).toBe(true);
    expect(sideShowsSurname(side("HARRIS, GREG"), "HARRIS")).toBe(false);
    const both = side("GREG ALLEN HARRIS");
    expect(surnameOnBothSides("Greg Allen", side("GREG ALLEN HARRIS\nRED SOX PITCHER"), side(BACK.replace("JOHN SAMPLEMAN", "GREG ALLEN HARRIS")))).toBe(false);
    expect(sideShowsSurname(both, "ALLEN")).toBe(false);
  });

  it("a short surname needs a whole word: SON is not JACKSON, RAY is not ARRAY, LEE is not JUBILEE", () => {
    expect(sideShowsSurname(side("JACKSON"), "SON")).toBe(false);
    expect(sideShowsSurname(side("ARRAY"), "RAY")).toBe(false);
    expect(sideShowsSurname(side("JUBILEE"), "LEE")).toBe(false);
    expect(sideShowsSurname(side("JOHNNY RAY"), "RAY")).toBe(true);
    // A glued name counts only as the line's one word, not as the end of a later word.
    expect(sideShowsSurname(side("THE BLACKBURNS"), "BURNS")).toBe(false);
  });

  it("a name the reader split at punctuation or a letter gap still counts: O'Neal read as O NEAL, SMITH JONES, HAR RIS", () => {
    expect(sideShowsSurname(side("SHAQUILLE O NEAL"), surnameOf("Shaquille O'Neal")!)).toBe(true);
    expect(sideShowsSurname(side("ANNA SMITH JONES"), surnameOf("Anna Smith-Jones")!)).toBe(true);
    expect(sideShowsSurname(side("GREG HAR RIS"), "HARRIS")).toBe(true);
  });

  it("needs a front and a back: one photo, one side without the name, two backs or two fronts never pass", () => {
    const front = side("GREGHARRIS\nRED SOX·PITCHER");
    const back = side(BACK.replace("JOHN SAMPLEMAN", "GREG\nALLEN\nHARRIS"));
    expect(surnameOnBothSides("Greg Harris", front, back)).toBe(true);
    // The middle name taken as the first name: ALLEN is not on the front.
    expect(surnameOnBothSides("Greg Allen", front, back)).toBe(false);
    expect(surnameOnBothSides("Greg Harris", front, null)).toBe(false);
    expect(surnameOnBothSides("Greg Harris", null, back)).toBe(false);
    expect(surnameOnBothSides(null, front, back)).toBe(false);
    const fullBack = side(BACK);
    expect(surnameOnBothSides("John Sampleman", fullBack, fullBack)).toBe(false);
    // Two fronts (the front twice check missed it): the second is no back.
    expect(surnameOnBothSides("John Sampleman", side(FRONT), side(FRONT))).toBe(false);
    // The photos swapped: the "front" is the back.
    expect(surnameOnBothSides("John Sampleman", fullBack, side(FRONT))).toBe(false);
    expect(surnameOnBothSides("John Sampleman", side(FRONT), fullBack)).toBe(true);
  });
});

describe("the filing guard on a whole card", () => {
  it("a made-up card whose surname is printed on both sides still files by itself", async () => {
    const item = await single(FRONT, BACK);
    expect(item).toMatchObject({ player: "John Sampleman", year: 1990, brand: "Score", cardNumber: "512" });
    expect(item.evidence?.certainty).toMatchObject({ player: "sure", year: "sure", brand: "sure" });
    expect(item.evidence?.hold ?? []).not.toContain("name_one_side");
    expect(item.evidence?.mayFile).toBe(true);
    expect(item.confidence).toBeGreaterThanOrEqual(REVIEW_THRESHOLD);
  });

  it("the same card with the surname on one side only is held: player unsure, below the review line", async () => {
    const item = await single(FRONT_NO_NAME, BACK);
    expect(item.player).toBe("John Sampleman");
    expect(item.evidence?.certainty?.player).toBe("unsure");
    expect(item.evidence?.hold).toContain("name_one_side");
    // The words in Review: the reason is stored with the item (Task 11), and mayFile said no.
    expect(item.evidence?.why?.player).toBe("one_side");
    expect(item.evidence?.mayFile).toBe(false);
    expect(item.confidence).toBeLessThan(REVIEW_THRESHOLD);
  });

  it("a one card scan of one photo is held, even when that photo is the back with the name", async () => {
    for (const only of [FRONT, BACK]) {
      const item = await single(only, null);
      expect(item.evidence?.hold).toContain("name_one_side");
      expect(item.confidence).toBeLessThanOrEqual(0.7);
    }
  });

  it("a one card scan whose two photos both show the back is held", async () => {
    const item = await single(BACK, BACK);
    expect(item.evidence?.hold).toContain("name_one_side");
    expect(item.confidence).toBeLessThanOrEqual(0.7);
  });

  it("the outside player lookup alone cannot lift a card: same confidence and certainty with or without it", async () => {
    for (const [front, back] of [[FRONT, BACK], [FRONT_NO_NAME, BACK], [FRONT, null]] as const) {
      const plain = await single(front, back);
      const known = await single(front, back, async (name) => (name === "John Sampleman" ? facts : null));
      expect(known.notes).toMatch(/Wikidata/);
      expect(known.confidence).toBe(plain.confidence);
      expect(known.evidence?.certainty).toEqual(plain.evidence?.certainty);
      expect(known.evidence?.hold).toEqual(plain.evidence?.hold);
    }
  });
});

describe("the owner's scans 14 to 16, recorded reader text", () => {
  it("live15 (Harris): Greg Harris, never Greg Allen, the same with a lookup that knows the name read", async () => {
    const { front, back } = recordedLiveSingle("live15");
    const seen: number[] = [];
    for (const lookup of [async () => null, async (name: string) => ({ ...facts, name })]) {
      const [item] = await new FreeRecognizer({ reader: replay([front, back]), lookup })
        .recognize({ mode: "single", photos: await liveSinglePhotos("live15") });
      // D11: GREGHARRIS split by GREG and HARRIS read on the back; the heading GREG ALLEN HARRIS confirms it.
      expect(item.player).toBe("Greg Harris");
      expect(item.evidence?.certainty?.player).toBe("sure");
      seen.push(item.confidence);
    }
    // The outside lookup adds nothing (D3).
    expect(seen[1]).toBe(seen[0]);
  });

  // Belliard (live14) files once its four key fields are each confirmed twice (task 8 and 9).
  const FILES: Partial<Record<(typeof LIVE_NEW_SINGLES)[number], { player: string; year: number; brand: string; cardNumber: string }>> = {
    live14: { player: "Rafael Belliard", year: 1992, brand: "Donruss", cardNumber: "107" },
  };
  for (const id of LIVE_NEW_SINGLES.filter((x) => x !== "live15")) {
    it(`${id}: files only with its key fields right, and no player marked sure without its surname on both sides`, async () => {
      const { front, back } = recordedLiveSingle(id);
      const [item] = await new FreeRecognizer({ reader: replay([front, back]), lookup: async () => null })
        .recognize({ mode: "single", photos: await liveSinglePhotos(id) });
      const want = FILES[id];
      if (want) expect(item).toMatchObject(want);
      else expect(item.confidence).toBeLessThan(REVIEW_THRESHOLD);
      if (item.evidence?.certainty?.player === "sure") expect(surnameOnBothSides(item.player ?? null, front, back)).toBe(true);
      else expect(item.evidence?.hold).toContain("name_one_side");
    });
  }
});
