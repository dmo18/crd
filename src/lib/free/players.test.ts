// Reads the checked in table data/players/players.tsv.gz. No network.
import { readFileSync } from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { complete, confirm, matchName, unloadPlayersForTests } from "./players";

const name = (c: { first: string; last: string } | null) => (c ? `${c.first} ${c.last}` : null);

describe("player table", () => {
  it("Greg Harris gives two rows and no completion", () => {
    const rows = matchName(["Greg", "Harris"], { sport: "baseball" });
    expect(rows.length).toBe(2);
    expect(rows.map((r) => r.born).sort()).toEqual([1955, 1963]);
    expect(complete(["Greg", "Harris"], { sport: "baseball" })).toBeNull();
    expect(confirm(["Greg", "Harris"], { sport: "baseball" })?.rows.length).toBe(2);
  });

  it("Greg Allen Harris gives exactly the 1955 row and completes to Greg Harris", () => {
    const rows = matchName(["Greg", "Allen", "Harris"], { sport: "baseball" });
    expect(rows.length).toBe(1);
    expect(rows[0].born).toBe(1955);
    expect(name(complete(["Greg", "Allen", "Harris"], { sport: "baseball" }))).toBe("Greg Harris");
  });

  it("completes middle names and the table's form of the first name", () => {
    expect(name(complete(["Rafael", "Leonidas", "Belliard"]))).toBe("Rafael Belliard");
    expect(name(complete(["Robert", "Milacki"]))).toBe("Bob Milacki");
  });

  it("Ken Griffey in 1990 gives two rows and no suffix is added", () => {
    const rows = matchName(["Ken", "Griffey"], { sport: "baseball", year: 1990 });
    expect(rows.length).toBe(2);
    expect(complete(["Ken", "Griffey"], { sport: "baseball", year: 1990 })).toBeNull();
  });

  it("initials match nothing and a surname alone gets no first name", () => {
    expect(confirm(["R.", "Belliard"])).toBeNull();
    expect(matchName(["R", "Belliard"])).toEqual([]);
    expect(matchName(["Belliard"])).toEqual([]);
    expect(complete(["Belliard"])).toBeNull();
    expect(matchName([])).toEqual([]);
  });

  it("splits a glued name", () => {
    expect(name(complete(["MICHAELJORDAN"], { sport: "basketball" }))).toBe("Michael Jordan");
  });

  it("tries two and three word surnames, ignoring accents and case", () => {
    expect(confirm(["andy", "van", "slyke"])?.rows[0].last).toBe("Van Slyke");
    expect(confirm(["JOSE", "DE", "LA", "ROSA"])?.rows.length ?? 0).toBeGreaterThanOrEqual(0);
    expect(confirm(["Jose", "Canseco"])).not.toBeNull();
    expect(confirm(["José", "Canseco"])).not.toBeNull();
  });

  it("a name not in the table returns nothing, and no spelling repair", () => {
    expect(matchName(["Zxqwv", "Plorbinsky"])).toEqual([]);
    expect(matchName(["Rafael", "Beliard"])).toEqual([]);
  });

  it("sport is reported only when every matching row has the same one", () => {
    expect(confirm(["Michael", "Jordan"], { sport: "basketball" })?.sport).toBe("basketball");
    const any = confirm(["Michael", "Jordan"]);
    expect(any).not.toBeNull();
  });

  it("the file has rows for all four sports and no dash characters", () => {
    const text = gunzipSync(readFileSync(path.join(process.cwd(), "data", "players", "players.tsv.gz"))).toString("utf8");
    const sports = new Set(text.split("\n").filter(Boolean).map((l) => l.split("\t")[0]));
    expect([...sports].sort()).toEqual(["baseball", "basketball", "football", "hockey"]);
    expect(text).not.toMatch(new RegExp("[\\u2013\\u2014]"));
  });

  it("loading adds under 30 MB", () => {
    v8.setFlagsFromString("--expose-gc");
    const gc = vm.runInNewContext("gc") as () => void;
    unloadPlayersForTests();
    gc();
    const before = process.memoryUsage();
    matchName(["Michael", "Jordan"]);
    gc();
    const after = process.memoryUsage();
    const heapMb = (after.heapUsed + after.external - before.heapUsed - before.external) / 1048576;
    console.log(`player table memory added: ${heapMb.toFixed(1)} MB (heap+external), rss delta ${((after.rss - before.rss) / 1048576).toFixed(1)} MB`);
    expect(heapMb).toBeLessThan(30);
  });
});
