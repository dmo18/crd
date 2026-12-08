import { describe, expect, it } from "vitest";
import { recordedLiveSingle } from "../../../tests/helpers/ocr-fixture";
import type { OcrResult } from "./ocr";
import { parseCardText } from "./parse";

/** Lines as [text, y, x, w, h] (fractions of the side). */
type Row = [string, number, number?, number?, number?];

function ocr(rows: Row[]): OcrResult {
  const lines = rows.map(([text, y, x = 0.1, w = 0.6, h = 0.04]) => ({ text, confidence: 0.95, box: { x, y, w, h } }));
  return { text: lines.map((l) => l.text).join("\n"), lines, confidence: 0.95 };
}

const parse = (front: Row[] | null, back: Row[] | null) => parseCardText(front ? ocr(front) : null, back ? ocr(back) : null);
const kinds = (p: ReturnType<typeof parse>) => p.observations.filter((o) => o.field === "player").map((o) => o.kind);

describe("the owner's scans 14 to 16, recorded reader text (plan D11)", () => {
  it("live14: RAFAEL BELLIARD on the front, RAFAEL / LEONIDAS / BELLIARD stacked on the back: Rafael Belliard, sure", () => {
    const { front, back } = recordedLiveSingle("live14");
    const p = parseCardText(front, back);
    expect(p.player).toBe("Rafael Belliard");
    expect(p.certainty.player).toBe("sure");
    // The heading is one name of three words, no word dropped.
    expect(p.playerCandidates).toContain("Rafael Leonidas Belliard");
  });

  it("live15: GREGHARRIS split by GREG and HARRIS read on the back, confirmed by GREG ALLEN HARRIS: Greg Harris, sure", () => {
    const { front, back } = recordedLiveSingle("live15");
    const p = parseCardText(front, back);
    expect(p.player).toBe("Greg Harris");
    expect(p.certainty.player).toBe("sure");
    expect(kinds(p)).toEqual(expect.arrayContaining(["front_glued_name", "back_heading_name"]));
  });

  it("live16: MICHAEL JORDAN on the front, MICHAELJORDAN on the back: Michael Jordan, sure", () => {
    const { front, back } = recordedLiveSingle("live16");
    const p = parseCardText(front, back);
    expect(p.player).toBe("Michael Jordan");
    expect(p.certainty.player).toBe("sure");
    expect(kinds(p)).toEqual(expect.arrayContaining(["front_name_line", "back_glued_name"]));
  });
});

describe("the name rule on made up text", () => {
  const heading: Row[] = [["RAFAEL", 0.09, 0.16, 0.18, 0.075], ["LEONIDAS", 0.14, 0.1, 0.24, 0.08], ["BELLIARD", 0.2, 0.11, 0.23, 0.08], ["Born: Oct. 24, 1961", 0.3, 0.1, 0.3, 0.03],
    ["Home: Atlanta, GA", 0.34, 0.1, 0.3, 0.03], ["Bats: Right Throws: Right", 0.38, 0.1, 0.3, 0.03], ["CAREER HIGHLIGHTS", 0.42, 0.6, 0.3, 0.03]];

  it("a back heading with middle names and one table row: first and last word", () => {
    const p = parse(null, heading);
    expect(p.player).toBe("Rafael Belliard");
  });

  it("a back heading with middle names, no front and no table row (a year outside his seasons) stays whole and unsure", () => {
    const p = parse(null, [...heading, ["© 1950 LEAF, INC. PRINTED IN U.S.A.", 0.95, 0.1, 0.8, 0.03]]);
    expect(p.player).toBe("Rafael Leonidas Belliard");
    expect(p.certainty.player).toBe("unsure");
  });

  it("BOB on the front, ROBERT on the back: Bob Milacki, sure with the table; surname agreed and unsure without it", () => {
    const back: Row[] = [["ROBERT", 0.08, 0.15, 0.19, 0.08], ["MILACKI", 0.14, 0.14, 0.2, 0.08], ["Born: July 28, 1964", 0.22, 0.16, 0.17, 0.045]];
    const p = parse([["BOB MILACKI", 0.82, 0.24, 0.5, 0.07]], back);
    expect(p).toMatchObject({ player: "Bob Milacki", playerAgree: true });
    expect(p.certainty.player).toBe("sure");
    // A made up player of the same shape: the table lists no one, so only the surname is agreed.
    const q = parse([["BOB QUONSETTLE", 0.82, 0.24, 0.5, 0.07]], [["ROBERT", 0.08, 0.15, 0.19, 0.08], ["QUONSETTLE", 0.14, 0.14, 0.2, 0.08], ["Born: July 28, 1964", 0.22, 0.16, 0.17, 0.045]]);
    expect(q).toMatchObject({ player: "Bob Quonsettle", playerAgree: true });
    expect(q.certainty.player).toBe("unsure");
    expect(q.conflicts).toEqual([]);
  });

  it("a glued name is split by words read on the other side, either way round", () => {
    const glued = parse([["MICHAELJORDAN", 0.85, 0.2, 0.37, 0.05]], [["MICHAEL JORDAN", 0.1, 0.2, 0.4, 0.07], ["HEIGHT: 6'6\" WEIGHT: 195", 0.3, 0.1, 0.4, 0.03]]);
    expect(glued.player).toBe("Michael Jordan");
    expect(glued.certainty.player).toBe("sure");
    const back = parse([["MICHAEL JORDAN", 0.85, 0.2, 0.37, 0.05]], [["MICHAELJORDAN", 0.66, 0.19, 0.32, 0.076], ["HEIGHT: 6'6\"", 0.3, 0.1, 0.2, 0.03], ["WEIGHT: 195", 0.33, 0.1, 0.2, 0.03]]);
    expect(back.player).toBe("Michael Jordan");
    expect(back.certainty.player).toBe("sure");
  });

  it("a surname alone stays alone: never given a first name", () => {
    expect(parse([["JORDAN", 0.85, 0.2, 0.37, 0.05]], null).player).toBeNull();
    expect(parse(null, [["BELLIARD", 0.1, 0.2, 0.3, 0.08], ["Born: Oct. 24, 1961", 0.3]]).player).toBeNull();
  });

  it("a different surname in the back's large heading holds the name (another person)", () => {
    const p = parse([["MICHAEL JORDAN", 0.85, 0.2, 0.37, 0.05]], [["SCOTTIE PIPPEN", 0.08, 0.2, 0.5, 0.09], ["HEIGHT: 6'7\"", 0.3, 0.1, 0.2, 0.03], ["WEIGHT: 210", 0.33, 0.1, 0.2, 0.03]]);
    expect(p.player).toBeNull();
  });
});
