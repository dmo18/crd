import { describe, expect, it } from "vitest";
import { recordedLiveSingle, recordedRealCard } from "../../../tests/helpers/ocr-fixture";
import type { OcrResult } from "./ocr";
import { parseCardText } from "./parse";
import { COPYRIGHT_YEARS, decideYear, type YearFacts } from "./year";

const ocr = (rows: [string, number, number, number, number][]): OcrResult => ({
  text: rows.map((r) => r[0]).join("\n"),
  lines: rows.map(([text, y, x, w, h]) => ({ text, confidence: 0.97, box: { x, y, w, h } })),
  confidence: 0.97,
});
const none: YearFacts = { front: null, notice: null, stats: null, setLines: [], logoShortYear: null, label: null, brand: null };

describe("year, brand, set, number, team and sport on the owner's recorded scans (tasks 8 and 9)", () => {
  it("live14 Belliard: 1992 Donruss #107 Atlanta Braves, each sure", () => {
    const { front, back } = recordedLiveSingle("live14");
    const p = parseCardText(front, back);
    expect(p).toMatchObject({ year: 1992, brand: "Donruss", cardNumber: "107", team: "Atlanta Braves", sport: "baseball" });
    expect(p.certainty).toMatchObject({ year: "sure", brand: "sure", cardNumber: "sure", team: "sure" });
  });

  it("live15 Harris: 1992 Donruss #113 Boston Red Sox, each sure", () => {
    const { front, back } = recordedLiveSingle("live15");
    const p = parseCardText(front, back);
    expect(p).toMatchObject({ year: 1992, brand: "Donruss", cardNumber: "113", team: "Boston Red Sox" });
    expect(p.certainty).toMatchObject({ year: "sure", brand: "sure", cardNumber: "sure", team: "sure" });
  });

  it("live16 Jordan: 1993 Fleer from '93-94FLEER', the set Ultra only confirmed (UTRA); Chicago Bulls by the team finder (the stat table's club alone writes no team)", () => {
    const { front, back } = recordedLiveSingle("live16");
    const p = parseCardText(front, back);
    expect(p).toMatchObject({ year: 1993, brand: "Fleer", setName: null, cardNumber: "30", team: "Chicago Bulls", sport: "basketball" });
    expect(p.certainty.year).toBe("sure");
  });

  it("Milacki 1992 and Mills 1991 Impel", () => {
    const m = recordedRealCard("milacki");
    expect(parseCardText(m.front, m.back)).toMatchObject({ year: 1992, brand: "Donruss" });
    const b = recordedRealCard("mills");
    expect(parseCardText(b.front, b.back)).toMatchObject({ year: 1991, brand: "Impel" });
  });
});

describe("the year rule (D12)", () => {
  it("the maker word glued to the season or year is read apart: '934FLEER', 'DONRUSSI992'", () => {
    expect(parseCardText(ocr([["934FLEER", 0.2, 0.6, 0.2, 0.06]]), null)).toMatchObject({ year: 1993, brand: "Fleer" });
    expect(parseCardText(ocr([["DONRUSSI992", 0.08, 0.2, 0.6, 0.03]]), null)).toMatchObject({ year: 1992, brand: "Donruss" });
  });

  it("a stat season plus one is a guess: never the only sign, never sure with another guess", () => {
    const stats = { lastSeason: 1991, twoYear: false, year: 1992, place: "stats" };
    expect(decideYear({ ...none, stats })).toMatchObject({ value: "1992", sure: false, fromStats: true });
    // A copyright of a maker without a convention entry is a guess too.
    expect(decideYear({ ...none, stats, notice: { year: 1991, makers: ["impel"], place: "c" } })).toMatchObject({ value: "1992", sure: false });
  });

  it("'1991 LEAF, INC' is a licensor's line: the card year is the next year only for Donruss, named by its logo or band", () => {
    const stats = { lastSeason: 1991, twoYear: false, year: 1992, place: "stats" };
    const notice = { year: 1991, makers: ["leafinc"], place: "c" };
    expect(decideYear({ ...none, stats, notice, brand: "Donruss" })).toMatchObject({ value: "1992", sure: true });
    expect(decideYear({ ...none, stats, notice, brand: null })).toMatchObject({ value: "1992", sure: false });
  });

  it("a misread stat row cannot make a wrong year sure: the copyright convention and the guess must agree", () => {
    // Stats misread as ending 1989 with a 1991 Topps copyright: the printed copyright decides, unsure.
    const d = decideYear({ ...none, stats: { lastSeason: 1989, twoYear: false, year: 1990, place: "stats" }, notice: { year: 1991, makers: ["topps"], place: "c" } });
    expect(d).toMatchObject({ value: "1991", sure: false });
  });

  it("a stat table past the card's year leaves the year blank", () => {
    const d = decideYear({ ...none, front: { year: 1990, season: false, place: "f" }, stats: { lastSeason: 1991, twoYear: false, year: 1992, place: "stats" } });
    expect(d).toMatchObject({ value: null, conflict: true });
  });

  it("every copyright convention names its cards", () => {
    for (const c of COPYRIGHT_YEARS) expect(c.convention).toMatch(/(19|20)\d\d/);
  });
});

describe("name pieces read as boxes on one row", () => {
  it("'TIM' and 'HARDAWAY' read apart on the back's name line pair with the front", () => {
    const front = ocr([["NMHARDAWAY", 0.82, 0.2, 0.44, 0.05], ["FLEER", 0.0, 0.73, 0.13, 0.06]]);
    const back = ocr([["65", 0.07, 0.06, 0.09, 0.08], ["HARDAWAY", 0.71, 0.224, 0.264, 0.05], ["TIM", 0.716, 0.165, 0.063, 0.043], ["BORN: 9/1/66", 0.43, 0.05, 0.08, 0.03], ["CHICAGO, ILLINOIS", 0.47, 0.05, 0.1, 0.03], ["DRAFTED: 1ST RD", 0.54, 0.05, 0.09, 0.03], ["COLLEGE: TEXAS-EL PASO", 0.61, 0.05, 0.1, 0.03]]);
    expect(parseCardText(front, back).player).toBe("Tim Hardaway");
  });
});
