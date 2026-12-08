import { describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { buildFirstSuggestion, parseFirstSuggestion, sourcesFor } from "@/lib/catalog/sources";
import { confidenceOf, mayFile, type Certainty } from "@/lib/free/evidence";
import { recognizedItemSchema, type ReadEvidence, type RecognizedItem } from "@/lib/recognition/types";
import { itemFromRecognition } from "./from-recognition";
import { checkReasons, reasonText, whyForRead } from "./why";
import { reviewGroupOf } from "./review-groups";
import { items } from "@/db/schema";

const none = { duplicate: null, catalogDifferences: [], catalogPickOpen: false };

describe("whyForRead: one code per unsure field", () => {
  it("name on one side, a disagreement, a value the card did not give, and the plain case", () => {
    const why = whyForRead({
      certainty: { player: "unsure", year: "unsure", brand: "unsure", cardNumber: "unsure", team: "sure" },
      hold: ["name_one_side"], conflicts: ["year"], notRead: ["brand"],
    });
    expect(why).toEqual({ player: "one_side", year: "differ", brand: "not_printed", cardNumber: "once" });
  });

  it("a disagreement on the name wins over one side only", () => {
    expect(whyForRead({ certainty: { player: "unsure" }, hold: ["name_one_side", "signs_disagree"], conflicts: ["player"], notRead: [] }).player).toBe("differ");
  });

  it("a year that disagrees says nothing about the name; a year outside the seasons says so", () => {
    expect(whyForRead({ certainty: { player: "unsure", year: "unsure" }, hold: ["name_one_side", "signs_disagree"], conflicts: ["year"], notRead: [] }))
      .toEqual({ player: "one_side", year: "differ" });
    expect(whyForRead({ certainty: { player: "unsure", cardNumber: "unsure" }, hold: ["signs_disagree"], conflicts: ["year"], notRead: [] }))
      .toEqual({ player: "once", cardNumber: "once" });
    expect(whyForRead({ certainty: { year: "unsure" }, hold: ["year_outside_seasons"], conflicts: [], notRead: [] }).year).toBe("outside_seasons");
    expect(reasonText("year", "outside_seasons")).toBe("Year outside the seasons the player played");
  });

  it("sure fields get no reason", () => {
    expect(whyForRead({ certainty: { year: "sure" }, hold: [], conflicts: [], notRead: [] })).toEqual({});
  });
});

describe("the words", () => {
  it("are plain, with no dashes and no AI", () => {
    const words = (["player", "year", "brand", "cardNumber", "setName", "team", "sport", "variation"] as const)
      .flatMap((f) => (["one_side", "once", "differ", "not_printed", "outside_seasons"] as const).map((c) => reasonText(f, c)));
    expect(reasonText("player", "one_side")).toBe("Name read on one side only");
    expect(reasonText("year", "once")).toBe("Year read once");
    expect(reasonText("year", "differ")).toBe("Front and back show different years");
    expect(reasonText("brand", "not_printed")).toBe("Brand not printed where the reader could see it");
    for (const w of words) expect(w).not.toMatch(/[–—]|\bAI\b/);
  });
});

describe("stored on the item and shown", () => {
  const read = { sport: "baseball", year: 1992, brand: "Donruss", cardNumber: "113", player: "Greg Harris" } as const;
  const db = createDb(":memory:");
  const make = (extra: Record<string, unknown>) => db.insert(items).values({
    kind: "card", status: "needs_review", title: "C", ...read, fieldSources: sourcesFor(read, "reading"),
    firstSuggestion: buildFirstSuggestion(read, { confidence: 0.6, reader: "free", at: new Date(1000), unsure: ["player", "year"], ...extra }),
  }).returning().get();

  it("keeps a reason only for a field stored as unsure, and shows it on Review", () => {
    const item = make({ why: { player: "one_side", year: "once", brand: "differ" } });
    expect(parseFirstSuggestion(item.firstSuggestion)!.why).toEqual({ player: "one_side", year: "once" });
    expect(checkReasons(item).map((r) => r.why)).toEqual(["Year read once", "Name read on one side only"]);
    expect(reviewGroupOf(item, none).checkWhy).toEqual(["Year read once", "Name read on one side only"]);
  });

  it("an item made before this change shows no reason (the old generic text stays)", () => {
    const item = make({});
    expect(parseFirstSuggestion(item.firstSuggestion)!.why).toBeUndefined();
    expect(checkReasons(item).map((r) => r.why)).toEqual([null, null]);
    expect(reviewGroupOf(item, none)).toMatchObject({ check: ["Year", "Player"], checkWhy: [] });
  });

  it("travels from the reader's evidence through itemFromRecognition", () => {
    const evidence: ReadEvidence = { certainty: { player: "unsure", year: "sure" }, why: { player: "one_side" }, mayFile: false };
    const r: RecognizedItem = recognizedItemSchema.parse({ kind: "card", confidence: 0.6, ...read });
    r.evidence = evidence;
    const row = itemFromRecognition(r, { scanId: 1, locationId: null, valueSource: "sample", now: new Date(1000) });
    expect(parseFirstSuggestion(row.firstSuggestion)!.why).toEqual({ player: "one_side" });
  });
});

describe("filing uses mayFile only", () => {
  const read = { sport: "baseball", year: 1992, brand: "Donruss", cardNumber: "113", player: "Greg Harris" } as const;
  const file = (confidence: number, evidence?: ReadEvidence) => {
    const r: RecognizedItem = recognizedItemSchema.parse({ kind: "card", confidence, ...read });
    if (evidence) r.evidence = evidence;
    return itemFromRecognition(r, { scanId: 1, locationId: null, valueSource: "sample", now: new Date(1000) }).status;
  };

  it("a card mayFile refused waits even with a high confidence; one it allowed files", () => {
    expect(file(0.9, { mayFile: false })).toBe("needs_review");
    expect(file(0.9, { mayFile: true })).toBe("confirmed");
    expect(file(0.7, { mayFile: true })).toBe("needs_review");
  });

  it("the reader's confidence is capped under the review line unless mayFile says yes (D3, D4)", () => {
    const sure: Certainty = { player: "sure", year: "sure", brand: "sure", cardNumber: "sure", team: "sure", sport: "sure" };
    const filled = { player: true, year: true, brand: true, cardNumber: true, team: true, sport: true };
    expect(mayFile(sure, true, [])).toBe(true);
    expect(confidenceOf(filled, sure, true)).toBeGreaterThanOrEqual(0.75);
    // Harris: the name has no sign on the front, so it is unsure and the card never files.
    const harris: Certainty = { ...sure, player: "unsure" };
    expect(mayFile(harris, false, ["name_one_side"])).toBe(false);
    expect(confidenceOf(filled, harris, false)).toBeLessThan(0.75);
    expect(mayFile(sure, false, [])).toBe(false);
    expect(mayFile(sure, true, ["reprint"])).toBe(false);
  });
});
