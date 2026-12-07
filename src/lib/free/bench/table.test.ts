import { describe, expect, it } from "vitest";
import { formatTable, safetyTotals, type SplitStats, type TableRow } from "./table";

const base: SplitStats = {
  cards: 3, secondsPerCard: 12.34,
  many: { scans: 0, made: 0, expected: 0, missing: 0, extra: 0 },
  photos: { found: 0, expected: 0 },
  fields: { right: 14, wrong: 1, blank: 6 },
  sureFields: { right: 9, wrong: 1, blank: 11 },
  wrongSure: 1, filed: 2, wronglyFiled: 1, fullySure: 1,
  text: { of: 3, surname: 3, number: 2, maker: 3 },
};

describe("formatTable", () => {
  it("prints one row per set and split with the numbers in their columns", () => {
    const rows: TableRow[] = [
      { set: "owner-live", split: "tune", stats: { ...base, many: { scans: 1, made: 4, expected: 5, missing: 1, extra: 0 }, photos: { found: 6, expected: 10 } } },
      { set: "web", split: "holdout", stats: { ...base, text: null } },
    ];
    const out = formatTable(rows).split("\n");
    expect(out).toHaveLength(4);
    expect(out[2]).toContain("owner-live tune");
    expect(out[2]).toContain("4/5 (1, 0)");
    expect(out[2]).toContain("6/10");
    expect(out[2]).toContain("14/1/6");
    expect(out[2]).toContain("3/2/3 of 3");
    expect(out[2]).toContain("12.3");
    expect(out[3]).toContain("held back");
    expect(out[3]).not.toContain("4/5");
  });
  it("adds the safety totals", () => {
    const rows: TableRow[] = [{ set: "a", split: "x", stats: base }, { set: "b", split: "y", stats: { ...base, wrongSure: 0, wronglyFiled: 2 } }];
    expect(safetyTotals(rows)).toEqual({ wrongSure: 1, wronglyFiled: 3 });
  });
});
