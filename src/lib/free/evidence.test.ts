import { describe, expect, it } from "vitest";
import { OBSERVATION_KINDS, confidenceOf, decide, mayFile, observe, type ObservationKind } from "./evidence";

describe("observation kinds", () => {
  it("every kind states its printing convention or two unrelated example cards", () => {
    const kinds = Object.entries(OBSERVATION_KINDS);
    expect(kinds.length).toBeGreaterThan(0);
    for (const [kind, def] of kinds) {
      // A convention is a sentence, with at least one example card in it (a year and a maker, or quoted print).
      expect(def.convention.length, kind).toBeGreaterThan(40);
      expect(/\b(19|20)\d\d\b|'[^']+'|[A-Z]{4,}/.test(def.convention), `${kind} names an example`).toBe(true);
    }
  });

  it("lists the kinds the player decision uses, each with its group", () => {
    const groups = Object.fromEntries(Object.entries(OBSERVATION_KINDS).map(([k, d]) => [k, d.group]));
    expect(groups).toMatchObject({
      front_name_line: "front_print",
      front_glued_name: "front_print",
      back_heading_name: "back_heading",
      back_header_name: "back_heading",
      back_glued_name: "back_heading",
      back_body_name: "back_body",
      table_name: "player_table",
    });
  });
});

describe("decide: the one rule (D2)", () => {
  const o = (value: string, kind: ObservationKind, place: string, pass = "whole") => observe("player", value, kind, place, pass);

  it("is sure with signs from two groups, at least one printed", () => {
    expect(decide([o("Greg Harris", "front_glued_name", "f2"), o("Greg Harris", "back_heading_name", "b1")], "player")).toMatchObject({ value: "Greg Harris", sure: true, conflict: false, groups: 2 });
    expect(decide([o("Greg Harris", "front_name_line", "f2"), o("Greg Harris", "table_name", "table", "table")], "player").sure).toBe(true);
  });

  it("two reads of the same place, or two places of one group, are one sign", () => {
    expect(decide([o("Bo Jackson", "front_name_line", "f1"), o("Bo Jackson", "front_name_line", "f1", "name")], "player").sure).toBe(false);
    expect(decide([o("Bo Jackson", "back_heading_name", "b1"), o("Bo Jackson", "back_glued_name", "b7")], "player").sure).toBe(false);
  });

  it("the table or a guess is never the only sign", () => {
    expect(decide([o("Bo Jackson", "table_name", "table", "table")], "player").sure).toBe(false);
    // Two guesses from two groups (the stat table, a copyright of a maker without a convention) are not sure.
    expect(decide([observe("year", "1992", "stat_season_plus_one", "stats"), observe("year", "1992", "copyright_year_unsure", "c")], "year").sure).toBe(false);
    expect(decide([observe("year", "1992", "stat_season_plus_one", "stats"), observe("year", "1992", "copyright_card_year", "c")], "year").sure).toBe(true);
  });

  it("a near miss confirms, never proposes", () => {
    const miss = observe("brand", "Donruss", "back_maker_near_miss", "b9");
    expect(decide([miss], "brand").value).toBeNull();
    expect(decide([miss, observe("brand", "Donruss", "front_maker", "f1")], "brand")).toMatchObject({ value: "Donruss", sure: true });
    // A near miss naming another value is no conflict.
    expect(decide([observe("brand", "Fleer", "front_maker", "f1"), observe("brand", "Fleer", "copyright_maker", "c"), observe("brand", "Donruss", "back_maker_near_miss", "b9")], "brand").sure).toBe(true);
  });

  it("a printed sign naming another value makes the field unsure, a conflict", () => {
    const d = decide([o("Bob Milacki", "front_name_line", "f0"), o("Bob Milacki", "table_name", "t", "table"), o("Robert Milacki", "back_heading_name", "b0")], "player", "Bob Milacki");
    expect(d).toMatchObject({ value: "Bob Milacki", sure: false, conflict: true });
  });

  it("without a shown value, takes the value with the most groups", () => {
    expect(decide([observe("cardNumber", "30", "corner_number", "corner"), observe("cardNumber", "30", "back_number_marker", "m"), observe("cardNumber", "23", "front_number_marker", "f")], "cardNumber").value).toBe("30");
  });

  it("the card number is printed once: two passes of different size reading it in one place make it sure", () => {
    const n = (pass: string) => observe("cardNumber", "107", "corner_number", "top right corner", pass);
    expect(decide([n("whole"), n("corner")], "cardNumber").sure).toBe(true);
    expect(decide([n("whole"), n("whole")], "cardNumber").sure).toBe(false);
    // Only the number has this exception.
    expect(decide([observe("year", "1992", "front_set_year", "x", "whole"), observe("year", "1992", "front_set_year", "x", "strip")], "year").sure).toBe(false);
  });
});

describe("confidence (D3) and filing (D4)", () => {
  const all = { player: true, year: true, brand: true, cardNumber: true };
  const sure = { player: "sure", year: "sure", brand: "sure", cardNumber: "sure" } as const;

  it("is 0.2 + 0.15 per key field (half when unsure), 0.05 each for a sure team and sport", () => {
    expect(confidenceOf({}, {}, false)).toBe(0.2);
    expect(confidenceOf(all, sure, true)).toBe(0.8);
    expect(confidenceOf({ ...all, team: true, sport: true }, { ...sure, team: "sure", sport: "sure" }, true)).toBe(0.9);
    expect(confidenceOf(all, { ...sure, cardNumber: "unsure" }, true)).toBe(0.73);
  });

  it("a card that may not file by itself is capped at 0.70, under the review line", () => {
    expect(confidenceOf({ ...all, team: true }, { ...sure, team: "sure" }, false)).toBe(0.7);
  });

  it("files only with the four key fields sure, the surname on both sides and no hold", () => {
    expect(mayFile(sure, true, [])).toBe(true);
    expect(mayFile({ ...sure, cardNumber: "unsure" }, true, [])).toBe(false);
    expect(mayFile(sure, false, [])).toBe(false);
    expect(mayFile(sure, true, ["reprint"])).toBe(false);
  });
});
