import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// The script is plain Node (scripts/add-owner-scan.mjs); tests use temp folders only.
import { addOwnerScan } from "../../../../scripts/add-owner-scan.mjs";

let root = "";
let from = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "crd-owner-scan-root-"));
  from = await mkdtemp(path.join(os.tmpdir(), "crd-owner-scan-from-"));
  for (const set of ["owner-live", "owner-exam"]) {
    await mkdir(path.join(root, set));
    await writeFile(path.join(root, set, "answers.json"), JSON.stringify({ note: "test", cards: [], scans: [] }, null, 2) + "\n");
  }
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(from, { recursive: true, force: true });
});

const answers = async (set: string) => JSON.parse(await readFile(path.join(root, set, "answers.json"), "utf8"));

describe("addOwnerScan", () => {
  it("copies a one-card scan and adds an empty entry with needsTruth", async () => {
    await writeFile(path.join(from, "scan17-0-front.jpg"), "front-bytes");
    await writeFile(path.join(from, "scan17-1-back.jpg"), "back-bytes");
    const out = await addOwnerScan({ root, from, scan: "17", to: "owner-live" });
    expect(out.status).toBe("added");
    expect(await readFile(path.join(root, "owner-live", "scan17-0-front.jpg"), "utf8")).toBe("front-bytes");
    const a = await answers("owner-live");
    expect(a.cards).toHaveLength(1);
    expect(a.cards[0]).toMatchObject({ id: "live17", front: "scan17-0-front.jpg", back: "scan17-1-back.jpg", split: "tune", needsTruth: true });
    expect(Object.values(a.cards[0].answer).every((v) => v === null)).toBe(true);
  });

  it("adds a many-cards scan to owner-exam as held back, with photoCards null", async () => {
    await writeFile(path.join(from, "scan18-0-source.jpg"), "p0");
    await writeFile(path.join(from, "scan18-1-source.jpg"), "p1");
    const out = await addOwnerScan({ root, from, scan: "18", to: "owner-exam" });
    expect(out.files).toEqual(["scan18-0-source.jpg", "scan18-1-source.jpg"]);
    const a = await answers("owner-exam");
    expect(a.scans).toHaveLength(1);
    expect(a.scans[0]).toMatchObject({ id: "exam18", mode: "multi", split: "holdout", photoCards: null, needsTruth: true });
  });

  it("never overwrites: a second run reports already there and changes nothing", async () => {
    await writeFile(path.join(from, "scan19-0-front.jpg"), "new");
    await addOwnerScan({ root, from, scan: "19", to: "owner-live" });
    const before = await readFile(path.join(root, "owner-live", "answers.json"), "utf8");
    const again = await addOwnerScan({ root, from, scan: "19", to: "owner-live" });
    expect(again).toEqual({ status: "already there", id: "live19" });
    expect(await readFile(path.join(root, "owner-live", "answers.json"), "utf8")).toBe(before);
  });

  it("leaves an existing photo alone when the entry is not there", async () => {
    await writeFile(path.join(root, "owner-live", "scan20-0-front.jpg"), "keep me");
    await writeFile(path.join(from, "scan20-0-front.jpg"), "other");
    const out = await addOwnerScan({ root, from, scan: "20", to: "owner-live" });
    expect(out.status).toBe("already there");
    expect(await readFile(path.join(root, "owner-live", "scan20-0-front.jpg"), "utf8")).toBe("keep me");
    expect((await answers("owner-live")).cards).toHaveLength(0);
  });

  it("refuses mixed kinds and unknown sets, changing nothing", async () => {
    await writeFile(path.join(from, "scan21-0-source.jpg"), "a");
    await writeFile(path.join(from, "scan21-1-front.jpg"), "b");
    await expect(addOwnerScan({ root, from, scan: "21", to: "owner-live" })).rejects.toThrow(/mixed/);
    await expect(addOwnerScan({ root, from, scan: "21", to: "web" })).rejects.toThrow(/owner-live or owner-exam/);
    expect((await answers("owner-live")).scans).toHaveLength(0);
  });
});
