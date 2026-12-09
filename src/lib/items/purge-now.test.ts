import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { bulkOps, images, items, scans, valuations } from "@/db/schema";
import { uploadsDir } from "@/lib/images/store";
import { binIds, previewForGood, selectionIdsForPurge } from "./bulk";
import { purgeItems, softDeleteItems } from "./bin";

let db: Db;
beforeEach(() => { db = createDb(":memory:"); });

const on = (f: string) => fs.access(path.join(uploadsDir(), f)).then(() => true, () => false);

/** An item with one photo (files on disk) and one value. */
async function make(title: string, scanId: number | null = null) {
  const id = crypto.randomUUID();
  const file = `${id}.avif`, thumb = `${id}_t.avif`;
  await fs.mkdir(uploadsDir(), { recursive: true });
  await fs.writeFile(path.join(uploadsDir(), file), "x");
  await fs.writeFile(path.join(uploadsDir(), thumb), "x");
  const row = db.insert(items).values({ kind: "card", title, scanId }).returning({ id: items.id }).get();
  db.insert(images).values({ itemId: row.id, role: "front", file, thumbFile: thumb, width: 1, height: 1, bytes: 1 }).run();
  db.insert(valuations).values({ itemId: row.id, source: "manual", valueCents: 100 }).run();
  return { id: row.id, file, thumb };
}
const undoFor = (ids: number[]) =>
  db.insert(bulkOps).values({ action: "set", summary: "x", itemCount: ids.length, undo: JSON.stringify({ items: ids.map((i) => [i, {}]) }) }).run();

describe("delete for good", () => {
  it("removes a live item: rows, photos, history, undo entries; others stay", async () => {
    const a = await make("A"), b = await make("B");
    undoFor([a.id]);
    undoFor([a.id, b.id]);
    expect(await purgeItems([a.id], db, true)).toBe(1);
    expect(db.select().from(items).where(eq(items.id, a.id)).get()).toBeUndefined();
    expect(db.select().from(images).where(eq(images.itemId, a.id)).all()).toHaveLength(0);
    expect(db.select().from(valuations).where(eq(valuations.itemId, a.id)).all()).toHaveLength(0);
    expect(await on(a.file)).toBe(false);
    expect(await on(a.thumb)).toBe(false);
    expect(await on(b.file)).toBe(true);
    expect(db.select().from(items).where(eq(items.id, b.id)).get()).toBeDefined();
    const ops = db.select().from(bulkOps).all();
    expect(ops).toHaveLength(1);
    expect(ops[0]!.undo).not.toContain(`[${a.id},`);
  });

  it("without the flag a live item is skipped (the old bin rule)", async () => {
    const a = await make("A");
    expect(await purgeItems([a.id], db)).toBe(0);
    expect(await on(a.file)).toBe(true);
  });

  it("removes a selection of live and binned items, up to the bulk limit", async () => {
    const a = await make("A"), b = await make("B"), c = await make("C");
    softDeleteItems([b.id], db);
    const ids = selectionIdsForPurge({ ids: [a.id, b.id] }, db);
    expect(ids).toEqual([a.id, b.id]);
    expect(await purgeItems(ids as number[], db, true)).toBe(2);
    expect(db.select().from(items).all().map((r) => r.id)).toEqual([c.id]);
    expect(await on(b.file)).toBe(false);
    expect(await on(c.file)).toBe(true);
    const many = selectionIdsForPurge({ ids: Array.from({ length: 501 }, (_, i) => i + 1) }, db);
    expect(many).toHaveProperty("error");
  });

  it("removes the scan too when it was the last item", async () => {
    const scan = db.insert(scans).values({ mode: "single", status: "done" }).returning({ id: scans.id }).get();
    const a = await make("A", scan.id);
    await purgeItems([a.id], db, true);
    expect(db.select().from(scans).all()).toHaveLength(0);
  });
});

describe("delete for good on all matching", () => {
  it("is refused when the matching list changed after the preview, and nothing is deleted", async () => {
    await make("A"); await make("B");
    const sel = { filters: {}, expectedCount: 2 };
    const p = previewForGood(sel, db);
    expect(p).toMatchObject({ count: 2 });
    const fingerprint = (p as { fingerprint: string }).fingerprint;
    expect(selectionIdsForPurge({ ...sel, fingerprint }, db)).toHaveLength(2);
    // Same count, different items: one is replaced between preview and confirm.
    db.delete(items).where(eq(items.title, "B")).run();
    await make("C");
    const r = selectionIdsForPurge({ ...sel, fingerprint }, db);
    expect(r).toEqual({ error: "The list changed. Look again." });
    expect(db.select().from(items).all()).toHaveLength(2);
    // No fingerprint at all is refused too.
    expect(selectionIdsForPurge(sel, db)).toHaveProperty("error");
  });
});

describe("a stale id", () => {
  it("does not hit a card made later", async () => {
    const a = await make("Old");
    await purgeItems([a.id], db, true);
    const b = await make("New");
    expect(b.id).toBeGreaterThan(a.id);
    expect(await purgeItems([a.id], db, true)).toBe(0);
    expect(db.select().from(items).where(eq(items.id, b.id)).get()).toBeDefined();
  });
});

describe("empty the bin", () => {
  it("removes only what is in the bin", async () => {
    const a = await make("A"), b = await make("B"), c = await make("C");
    softDeleteItems([b.id, c.id], db);
    expect(await purgeItems(binIds(db), db)).toBe(2);
    expect(db.select().from(items).all().map((r) => r.id)).toEqual([a.id]);
    expect(await on(a.file)).toBe(true);
    expect(await on(b.file)).toBe(false);
  });
});

describe("reader samples of a scan", () => {
  it("are removed when the last item of the scan is deleted for good, not before", async () => {
    const { samplesDir, keepReaderSamples } = await import("@/lib/scans/samples");
    const scan = db.insert(scans).values({ mode: "bulk" }).returning({ id: scans.id }).get().id;
    const other = db.insert(scans).values({ mode: "bulk" }).returning({ id: scans.id }).get().id;
    await keepReaderSamples(scan, [{ role: "front", data: Buffer.from("a") }]);
    await keepReaderSamples(other, [{ role: "front", data: Buffer.from("a") }]);
    const a = await make("A", scan), b = await make("B", scan);
    await purgeItems([a.id], db, true);
    expect(await fs.readdir(samplesDir())).toContain(`scan${scan}-0-front.jpg`);
    await purgeItems([b.id], db, true);
    const left = await fs.readdir(samplesDir());
    expect(left).not.toContain(`scan${scan}-0-front.jpg`);
    expect(left).toContain(`scan${other}-0-front.jpg`);
  });
});
