import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, setDbForTests, type Db } from "@/db";
import { bulkOps, images, items, scans } from "@/db/schema";
import { latestUndoable, undoBulk } from "@/lib/items/bulk";
import { undoLine } from "@/lib/items/undo-line";
import { parseFirstSuggestion } from "@/lib/catalog/sources";
import { recognizedItemSchema, type RecognizedItemInput, type Recognizer } from "@/lib/recognition/types";
import { createScan } from "./create";
import { processScan } from "./process";
import {
  canRereadScan, REREAD_BUSY, REREAD_CHANGED, REREAD_NONE_FOUND, REREAD_NOTHING, REREAD_PHOTOS_GONE, REREAD_TOUCHED,
  rereadableScanIds, rereadNote, rereadScan, startReread, startRereadAll, untouchedByOwner,
} from "./reread";
import { getScanView } from "./view";

async function photo(color = "#336699"): Promise<Buffer> {
  return sharp({ create: { width: 900, height: 1200, channels: 3, background: color } }).jpeg().toBuffer();
}

/** A fake reader: no network, no real reader. `calls` counts how often it was asked. */
function fake(result: RecognizedItemInput[], calls?: { n: number }, during?: () => void): Recognizer {
  return {
    name: "fake-model",
    async recognize() {
      if (calls) calls.n += 1;
      during?.();
      return result.map((r) => recognizedItemSchema.parse(r));
    },
  };
}

const waiting: RecognizedItemInput = {
  kind: "card", confidence: 0.5, sport: "baseball", year: 1991, brand: "Leaf", cardNumber: "107", player: "Rafael Leonidas",
  estimate: { lowCents: 100, highCents: 300, basis: "Guide." },
};
const better: RecognizedItemInput = { ...waiting, confidence: 0.9, year: 1992, brand: "Donruss", player: "Rafael Belliard" };

let db: Db;
beforeEach(() => { db = createDb(":memory:"); setDbForTests(db); });

async function firstScan(first: RecognizedItemInput[] = [waiting], mode: "single" | "multi" = "single") {
  const photos = mode === "single"
    ? [{ role: "front" as const, data: await photo() }, { role: "back" as const, data: await photo("#993333") }]
    : [{ role: "source" as const, data: await photo() }];
  const { scanId } = await createScan({ mode, photos }, db);
  await processScan(scanId, { db, recognizer: fake(first) });
  return scanId;
}
const live = (scanId: number) => db.select().from(items).where(and(eq(items.scanId, scanId))).all();

describe("Read again", () => {
  it("replaces the waiting cards, moves the photos, and writes one history entry", async () => {
    const scanId = await firstScan();
    const [old] = live(scanId);
    expect(old).toMatchObject({ status: "needs_review", player: "Rafael Leonidas" });
    expect(canRereadScan(scanId, db)).toBe(true);
    expect(getScanView(scanId, db)!.canReread).toBe(true);

    const at = new Date("2026-12-08T10:00:00Z");
    const r = await rereadScan(scanId, { db, recognizer: fake([better]), now: () => at });
    expect(r).toMatchObject({ ok: true, replaced: 1, found: 1 });

    const all = live(scanId);
    expect(all).toHaveLength(2);
    expect(all.find((i) => i.id === old!.id)!.deletedAt).toEqual(at);
    const fresh = all.find((i) => i.id !== old!.id)!;
    expect(fresh).toMatchObject({ player: "Rafael Belliard", status: "confirmed", deletedAt: null });
    expect(db.select().from(images).where(eq(images.scanId, scanId)).all().every((i) => i.itemId === fresh.id)).toBe(true);
    expect(db.select().from(scans).get()).toMatchObject({ itemCount: 1, status: "done" });
    const ops = db.select().from(bulkOps).all();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ action: "delete", summary: `Read scan ${scanId} again`, itemCount: 1 });
    expect(latestUndoable(db, at)).toMatchObject({ id: ops[0]!.id });
    expect(rereadNote(scanId)).toMatch(/Undo is under Manage/);
  });

  it("one Undo puts the old cards, their photos and the scan's counts back exactly", async () => {
    const scanId = await firstScan();
    const before = db.select().from(items).all();
    const photosBefore = db.select().from(images).all().map((i) => [i.id, i.itemId, i.role]);
    const scanBefore = db.select().from(scans).get()!;
    const at = new Date("2026-12-08T10:00:00Z");
    await rereadScan(scanId, { db, recognizer: fake([better, { ...better, player: "Greg Harris", cardNumber: "113" }]), now: () => at });
    expect(db.select().from(scans).get()!.itemCount).toBe(2);
    // Two cards now, so the photos belong to the scan, not to a card.
    expect(db.select().from(images).all().every((i) => i.itemId === null)).toBe(true);

    const opId = db.select().from(bulkOps).get()!.id;
    const undone = undoBulk(opId, db, new Date(at.getTime() + 1000));
    expect(undone).toMatchObject({ kind: "reread", restored: 1, removed: 2, skipped: 0 });
    if (!("error" in undone)) expect(undoLine(undone)).toMatch(/Put back the card as read before/);

    const after = db.select().from(items).all();
    expect(after.find((i) => i.id === before[0]!.id)).toEqual(before[0]);
    expect(after.filter((i) => i.id !== before[0]!.id).every((i) => i.deletedAt != null)).toBe(true);
    expect(db.select().from(images).all().map((i) => [i.id, i.itemId, i.role])).toEqual(photosBefore);
    expect(db.select().from(scans).get()).toMatchObject({ itemCount: scanBefore.itemCount, recognizer: scanBefore.recognizer });
  });

  it("Undo refuses, and changes nothing, once a new card was confirmed since", async () => {
    const scanId = await firstScan();
    const at = new Date("2026-12-08T10:00:00Z");
    await rereadScan(scanId, { db, recognizer: fake([better]), now: () => at });
    const fresh = live(scanId).find((i) => i.deletedAt == null)!;
    db.update(items).set({ status: "confirmed", updatedAt: new Date(at.getTime() + 5000) }).where(eq(items.id, fresh.id)).run();
    const r = undoBulk(db.select().from(bulkOps).get()!.id, db, new Date(at.getTime() + 9000));
    expect(r).toMatchObject({ error: expect.stringMatching(/cannot be undone/) });
    expect(live(scanId).filter((i) => i.deletedAt == null).map((i) => i.id)).toEqual([fresh.id]);
  });

  it("never touches a card the owner confirmed or edited: reads nothing, changes nothing", async () => {
    const scanId = await firstScan([waiting, { ...waiting, player: "Greg Harris", cardNumber: "113" }], "multi");
    const [a, b] = live(scanId);
    const calls = { n: 0 };
    const attempt = async () => (await startReread(scanId, { db, recognizer: fake([better], calls) }));

    // Confirmed by the owner (every confirm writes updatedAt).
    db.update(items).set({ status: "confirmed", updatedAt: new Date(a!.createdAt.getTime() + 1000) }).where(eq(items.id, a!.id)).run();
    expect(await attempt()).toMatchObject({ ok: false, status: 409, error: REREAD_TOUCHED });
    db.update(items).set({ status: "needs_review", updatedAt: a!.createdAt }).where(eq(items.id, a!.id)).run();
    // Sold or removed counts as touched.
    db.update(items).set({ status: "sold" }).where(eq(items.id, a!.id)).run();
    expect(await attempt()).toMatchObject({ ok: false, status: 409, error: REREAD_TOUCHED });
    db.update(items).set({ status: "needs_review" }).where(eq(items.id, a!.id)).run();

    // Edited by the owner: a later updatedAt.
    db.update(items).set({ updatedAt: new Date(a!.createdAt.getTime() + 1000) }).where(eq(items.id, b!.id)).run();
    expect(untouchedByOwner(db.select().from(items).where(eq(items.id, b!.id)).get()!)).toBe(false);
    expect(await attempt()).toMatchObject({ ok: false, error: REREAD_TOUCHED });
    expect(getScanView(scanId, db)!.canReread).toBe(false);
    db.update(items).set({ updatedAt: b!.createdAt }).where(eq(items.id, b!.id)).run();

    // A field the owner typed: marked owner.
    db.update(items).set({ fieldSources: JSON.stringify({ ...JSON.parse(b!.fieldSources!), player: "owner" }) }).where(eq(items.id, b!.id)).run();
    expect(await attempt()).toMatchObject({ ok: false, error: REREAD_TOUCHED });
    // A field with no mark at all counts as the owner's.
    db.update(items).set({ fieldSources: null }).where(eq(items.id, b!.id)).run();
    expect(await attempt()).toMatchObject({ ok: false, error: REREAD_TOUCHED });

    expect(calls.n).toBe(0);
    expect(db.select().from(bulkOps).all()).toHaveLength(0);
    expect(live(scanId).every((i) => i.deletedAt == null)).toBe(true);
  });

  it("a card the reader filed by itself, never touched by the owner, is read again", async () => {
    const scanId = await firstScan([{ ...waiting, confidence: 0.95 }]);
    const [old] = live(scanId);
    expect(old).toMatchObject({ status: "confirmed" });
    expect(untouchedByOwner(old!)).toBe(true);
    expect(canRereadScan(scanId, db)).toBe(true);
    const r = await rereadScan(scanId, { db, recognizer: fake([better]) });
    expect(r).toMatchObject({ ok: true, replaced: 1, found: 1 });
    expect(live(scanId).find((i) => i.deletedAt == null)).toMatchObject({ player: "Rafael Belliard", brand: "Donruss" });
  });

  it("Read all again queues every scan it is offered for, and only those", async () => {
    const a = await firstScan();
    const b = await firstScan([{ ...waiting, confidence: 0.95 }]);
    const c = await firstScan();
    const [touched] = live(c);
    db.update(items).set({ updatedAt: new Date(touched!.createdAt.getTime() + 1000) }).where(eq(items.id, touched!.id)).run();
    expect(rereadableScanIds(db)).toEqual([a, b]);
    const { enqueueJob } = await import("./process");
    vi.mocked(enqueueJob).mockClear();
    expect(await startRereadAll({ db, recognizer: fake([better]) })).toEqual({ ok: true, started: 2, skipped: 0 });
    expect(enqueueJob).toHaveBeenCalledTimes(2);
  });

  it("a card changed while the reader was working is not replaced", async () => {
    const scanId = await firstScan();
    const [old] = live(scanId);
    const r = await rereadScan(scanId, {
      db, recognizer: fake([better], undefined, () => { db.update(items).set({ status: "confirmed", updatedAt: new Date(old!.createdAt.getTime() + 1) }).where(eq(items.id, old!.id)).run(); }),
    });
    expect(r).toEqual({ ok: false, error: REREAD_CHANGED });
    expect(live(scanId)).toHaveLength(1);
    expect(db.select().from(bulkOps).all()).toHaveLength(0);
  });

  it("refuses while the scan is queued or being read", async () => {
    const scanId = await firstScan();
    for (const status of ["queued", "processing"] as const) {
      db.update(scans).set({ status }).where(eq(scans.id, scanId)).run();
      expect(await startReread(scanId, { db, recognizer: fake([better]) })).toMatchObject({ ok: false, status: 409, error: REREAD_BUSY });
      expect(canRereadScan(scanId, db)).toBe(false);
    }
    db.update(scans).set({ status: "failed" }).where(eq(scans.id, scanId)).run();
    expect(await startReread(scanId, { db })).toMatchObject({ ok: false, status: 409 });
    expect(await startReread(9999, { db })).toMatchObject({ ok: false, status: 404 });
  });

  it("says plainly when the stored photos are gone", async () => {
    const scanId = await firstScan();
    for (const row of db.select().from(images).where(eq(images.scanId, scanId)).all()) {
      db.update(images).set({ workFile: `gone-${row.id}.jpg`, file: `gone-${row.id}.avif` }).where(eq(images.id, row.id)).run();
    }
    expect(await startReread(scanId, { db, recognizer: fake([better]) })).toEqual({ ok: false, status: 410, error: REREAD_PHOTOS_GONE });
    expect(REREAD_PHOTOS_GONE).toBe("The photos of this scan are gone, so it cannot be read again.");
    db.delete(images).where(eq(images.scanId, scanId)).run();
    expect(await startReread(scanId, { db })).toMatchObject({ ok: false, status: 410, error: REREAD_PHOTOS_GONE });
    expect(live(scanId)).toHaveLength(1);
  });

  it("a reading that finds no card replaces nothing", async () => {
    const scanId = await firstScan();
    expect(await rereadScan(scanId, { db, recognizer: fake([]) })).toEqual({ ok: false, error: REREAD_NONE_FOUND });
    expect(live(scanId).map((i) => i.deletedAt)).toEqual([null]);
    expect(db.select().from(bulkOps).all()).toHaveLength(0);
  });

  it("a scan with no cards has nothing to read again", async () => {
    const scanId = await firstScan();
    db.update(items).set({ deletedAt: new Date() }).where(eq(items.scanId, scanId)).run();
    expect(await startReread(scanId, { db })).toMatchObject({ ok: false, error: REREAD_NOTHING });
  });

  it("many cards: the source photo is read again, each new card is its own item", async () => {
    const scanId = await firstScan([waiting, { ...waiting, player: "Greg Harris", cardNumber: "113" }], "multi");
    expect(live(scanId)).toHaveLength(2);
    const r = await rereadScan(scanId, { db, recognizer: fake([better]) });
    expect(r).toMatchObject({ ok: true, replaced: 2, found: 1 });
    expect(live(scanId).filter((i) => i.deletedAt == null)).toHaveLength(1);
    // The source photo stays with the scan.
    expect(db.select().from(images).where(eq(images.scanId, scanId)).all().map((i) => i.itemId)).toEqual([null]);
  });

  it("keeps what is known about untrimmed photos", async () => {
    const scanId = await firstScan();
    const [old] = live(scanId);
    const oldUncut = parseFirstSuggestion(old!.firstSuggestion)!.uncut;
    expect(oldUncut).toBeDefined();
    await rereadScan(scanId, { db, recognizer: fake([{ ...waiting, confidence: 0.5 }]) });
    const fresh = live(scanId).find((i) => i.deletedAt == null)!;
    expect(parseFirstSuggestion(fresh.firstSuggestion)!.uncut).toEqual(oldUncut);
  });
});

// The route: owner session and the origin check come from guardApi; the reading itself is not started here.
const signedIn = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/auth/guard", async (orig) => {
  const real = await orig<typeof import("@/lib/auth/guard")>();
  return { ...real, guardApi: (r: Request) => (signedIn.value ? Promise.resolve(null) : real.guardApi(r)) };
});
vi.mock("@/lib/scans/process", async (orig) => ({ ...(await orig<typeof import("@/lib/scans/process")>()), enqueueJob: vi.fn() }));

describe("POST /api/scans/[id]/reread", () => {
  const call = async (id: string) => {
    const { POST } = await import("@/app/api/scans/[id]/reread/route");
    return POST(new Request(`http://localhost/api/scans/${id}/reread`, { method: "POST" }), { params: Promise.resolve({ id }) });
  };

  it("needs the owner session", async () => {
    signedIn.value = false;
    expect((await call("1")).status).toBe(401);
  });

  it("validates the id, answers 404 and 409, and queues one job on success", async () => {
    signedIn.value = true;
    const { enqueueJob } = await import("./process");
    vi.mocked(enqueueJob).mockClear();
    expect((await call("abc")).status).toBe(404);
    expect((await call("-3")).status).toBe(404);
    expect((await call("777")).status).toBe(404);
    const scanId = await firstScan();
    db.update(scans).set({ status: "queued" }).where(eq(scans.id, scanId)).run();
    expect((await call(String(scanId))).status).toBe(409);
    db.update(scans).set({ status: "done" }).where(eq(scans.id, scanId)).run();
    const res = await call(String(scanId));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ started: true });
    expect(enqueueJob).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/scans/reread-all", () => {
  const call = async () => {
    const { POST } = await import("@/app/api/scans/reread-all/route");
    return POST(new Request("http://localhost/api/scans/reread-all", { method: "POST" }));
  };

  it("needs the owner session", async () => {
    signedIn.value = false;
    expect((await call()).status).toBe(401);
  });

  it("answers how many scans were queued", async () => {
    signedIn.value = true;
    const { enqueueJob } = await import("./process");
    vi.mocked(enqueueJob).mockClear();
    expect(await (await call()).json()).toEqual({ started: 0, skipped: 0 });
    await firstScan();
    await firstScan();
    const res = await call();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ started: 2, skipped: 0 });
    expect(enqueueJob).toHaveBeenCalledTimes(2);
  });
});
