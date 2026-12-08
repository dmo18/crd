import { describe, expect, it } from "vitest";
import { skipNeedsTruth } from "./truth";

describe("skipNeedsTruth", () => {
  it("keeps entries with answers and counts the ones waiting for truth", () => {
    const entries = [
      { id: "a" },
      { id: "b", needsTruth: true },
      { id: "c", needsTruth: false },
      { id: "d", needsTruth: true },
    ];
    const out = skipNeedsTruth(entries);
    expect(out.skipped).toBe(2);
    expect(out.kept.map((e) => e.id)).toEqual(["a", "c"]);
  });
  it("skips nothing when no entry waits", () => {
    expect(skipNeedsTruth([{ id: "a" }])).toEqual({ kept: [{ id: "a" }], skipped: 0 });
    expect(skipNeedsTruth([])).toEqual({ kept: [], skipped: 0 });
  });
});
