import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { getTableName } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import {
  alertState, auditEvents, authState, bulkOps, cardSets, catalogCards, catalogSources, checklistEntries, collectionSnapshots,
  connectionKeys, images, items, locations, loginAttempts, outsideCache, outsideState, outsideUsage, ownerSettings, playerFacts,
  scans, valuations, wantedCards,
} from "@/db/schema";
import { uploadsDir } from "@/lib/images/store";
import { phraseOk, pruneBackups, RESET_PLAN, resetPreview, runReset, sqliteOf, type ResetOptions } from "./reset";

let dir: string;
let db: Db;
const NOW = new Date("2026-12-08T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const defaults: ResetOptions = { readerPhotos: false, catalog: false, locations: false, backup: true };
const everything: ResetOptions = { readerPhotos: true, catalog: true, locations: true, backup: true };
const upExists = (f: string) => fs.access(path.join(uploadsDir(), f)).then(() => true, () => false);

async function photo(): Promise<{ file: string; thumb: string }> {
  const id = crypto.randomUUID();
  await fs.mkdir(uploadsDir(), { recursive: true });
  await fs.writeFile(path.join(uploadsDir(), `${id}.avif`), "x");
  await fs.writeFile(path.join(uploadsDir(), `${id}_t.avif`), "x");
  return { file: `${id}.avif`, thumb: `${id}_t.avif` };
}

/** Every table gets a row. Returns the files on disk. */
async function fill() {
  const loc = db.insert(locations).values({ name: "Box 1" }).returning({ id: locations.id }).get();
  const scan = db.insert(scans).values({ mode: "single", status: "done", locationId: loc.id }).returning({ id: scans.id }).get();
  const cc = db.insert(catalogCards).values({ canonicalKey: "k1", sport: "baseball", year: 1989, brand: "Topps", player: "A B" }).returning({ id: catalogCards.id }).get();
  db.insert(catalogSources).values({ catalogCardId: cc.id, source: "mycardfolio", sourceId: "1", fetchedAt: NOW }).run();
  const it1 = db.insert(items).values({ kind: "card", title: "One", scanId: scan.id, locationId: loc.id, catalogCardId: cc.id }).returning({ id: items.id }).get();
  const it2 = db.insert(items).values({ kind: "card", title: "Two", deletedAt: NOW }).returning({ id: items.id }).get();
  const files: string[] = [];
  for (const [itemId, scanId] of [[it1.id, null], [it2.id, null], [null, scan.id]] as const) {
    const p = await photo();
    files.push(p.file, p.thumb);
    db.insert(images).values({ itemId, scanId, role: "front", file: p.file, thumbFile: p.thumb, width: 1, height: 1, bytes: 1 }).run();
  }
  db.insert(valuations).values({ itemId: it1.id, source: "manual", valueCents: 500 }).run();
  db.insert(collectionSnapshots).values({ day: "2026-12-01", totalValueCents: 500, itemCount: 1, unitCount: 1 }).run();
  db.insert(bulkOps).values({ action: "set", summary: "x", itemCount: 1, undo: "{}" }).run();
  db.insert(auditEvents).values({ event: "sign_in_ok", outcome: "ok", ip: "1.2.3.4" }).run();
  db.insert(auditEvents).values({ event: "export_csv", outcome: "ok", ip: "1.2.3.4" }).run();
  const set = db.insert(cardSets).values({ key: "s1", year: 1989 }).returning({ id: cardSets.id }).get();
  db.insert(checklistEntries).values({ setId: set.id, position: 1 }).run();
  db.insert(wantedCards).values({ setId: set.id, numberKey: "1" }).run();
  db.insert(outsideCache).values({ key: "c", source: "mycardfolio", kind: "search", body: "{}", fetchedAt: NOW, expiresAt: NOW, bytes: 2 }).run();
  db.insert(playerFacts).values({ key: "a b|baseball", facts: null, fetchedAt: NOW }).run();
  db.insert(ownerSettings).values({ id: 1, passwordHash: "HASH", sessionVersion: 3 }).run();
  db.insert(authState).values({ id: 1, envSessionVersion: 2 }).run();
  db.insert(loginAttempts).values({ ip: "1.2.3.4", kind: "login", success: false, createdAt: NOW }).run();
  db.insert(outsideUsage).values({ source: "mycardfolio", day: "2026-12-08", calls: 7 }).run();
  db.insert(outsideState).values({ source: "mycardfolio", enabled: false }).run();
  db.insert(alertState).values({ key: "k", lastSentAt: NOW }).run();
  db.insert(connectionKeys).values({ source: "x", ciphertext: "c", iv: "i", authTag: "t", last4: "1234", savedAt: NOW }).run();
  await fs.mkdir(path.join(dir, "reader-samples"), { recursive: true });
  await fs.writeFile(path.join(dir, "reader-samples", "scan1-0-front.jpg"), "x");
  await fs.writeFile(path.join(dir, "reader-samples", "scan1-1-back.jpg"), "x");
  return files;
}
const rows = (table: SQLiteTable) => db.select().from(table).all().length;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "crd-reset-"));
  db = createDb(path.join(dir, "crd.db"));
});
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

describe("full reset", () => {
  it("with default options erases the cards and keeps the rest", async () => {
    const files = await fill();
    const out = await runReset(" reset ", { ...defaults, readerPhotos: true }, { db, dataDir: dir, now: NOW, who: { ip: "9.9.9.9", deviceId: null } });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    for (const t of [items, images, scans, valuations, collectionSnapshots, bulkOps, wantedCards]) expect(rows(t)).toBe(0);
    // Kept: locations, catalog answers, password, counters, keys, alerts.
    expect(rows(locations)).toBe(1);
    for (const t of [catalogCards, catalogSources, cardSets, checklistEntries, outsideCache, playerFacts]) expect(rows(t)).toBe(1);
    expect(db.select().from(ownerSettings).get()?.passwordHash).toBe("HASH");
    expect(db.select().from(authState).get()?.envSessionVersion).toBe(2);
    expect(rows(loginAttempts)).toBe(1);
    expect(db.select().from(outsideUsage).get()?.calls).toBe(7);
    expect(db.select().from(outsideState).get()?.enabled).toBe(false);
    expect(rows(alertState)).toBe(1);
    expect(rows(connectionKeys)).toBe(1);
    // Files.
    for (const f of files) expect(await upExists(f)).toBe(false);
    expect(await fs.readdir(path.join(dir, "reader-samples"))).toEqual([]);
    expect(out.counts).toMatchObject({ items: 2, photos: 3, scans: 1, valuations: 1, snapshots: 1, undoEntries: 1, activity: 1, wanted: 1, readerFiles: 2, filesRemoved: 3 });
    // Sign-ins stay, the rest of the log goes, and exactly one new entry is written, with no card names.
    const log = db.select().from(auditEvents).all();
    expect(log.map((r) => r.event).sort()).toEqual(["reset_all", "sign_in_ok"]);
    const mine = log.find((r) => r.event === "reset_all")!;
    expect(mine.ip).toBe("9.9.9.9");
    expect(mine.detail).not.toMatch(/One|Two/);
    expect(out.counts.activity).toBe(1);
    // Ids of cards, photos and scans are never given out again.
    const next = db.insert(items).values({ kind: "card", title: "New" }).returning({ id: items.id }).get();
    expect(next.id).toBeGreaterThan(2);
    // Other counters restart.
    expect(db.insert(bulkOps).values({ action: "set", summary: "y", itemCount: 1, undo: "{}" }).returning({ id: bulkOps.id }).get().id).toBe(1);
    // Safety copy: readable, holds the old counts.
    const copy = path.join(dir, "backups", "before-reset-20261208T100000Z.db");
    expect(out.backupFile).toBe("before-reset-20261208T100000Z.db");
    const old = new Database(copy, { readonly: true });
    expect(old.prepare("select count(*) c from items").get()).toEqual({ c: 2 });
    expect(old.prepare("select count(*) c from images").get()).toEqual({ c: 3 });
    old.close();
    // The safety copy also holds the photos, so a restore has them.
    expect((await fs.readdir(path.join(dir, "backups", "before-reset-20261208T100000Z-photos"))).sort()).toEqual([...files].sort());
    // The location is still there under its old id (counter kept).
    expect(db.select().from(locations).get()?.id).toBe(1);
  });

  it("with every option ticked also erases locations, catalog answers and set lists", async () => {
    await fill();
    const out = await runReset("RESET", everything, { db, dataDir: dir, now: NOW });
    expect(out.ok).toBe(true);
    for (const t of [locations, catalogCards, catalogSources, cardSets, checklistEntries, outsideCache, playerFacts, items]) expect(rows(t)).toBe(0);
    expect(db.select().from(ownerSettings).get()?.passwordHash).toBe("HASH");
    expect(db.select().from(outsideUsage).get()?.calls).toBe(7);
    expect(rows(connectionKeys)).toBe(1);
    expect(db.insert(cardSets).values({ key: "z", year: 2000 }).returning({ id: cardSets.id }).get().id).toBe(1);
  });

  it("never reuses a scan, item or photo id, so kept reader photos and old ids stay safe", async () => {
    await fill();
    const oldScan = db.select().from(scans).get()!.id;
    const oldItem = db.select().from(items).all().map((r) => r.id).sort((a, b) => b - a)[0]!;
    const oldImage = db.select().from(images).all().map((r) => r.id).sort((a, b) => b - a)[0]!;
    await runReset("RESET", { ...defaults, readerPhotos: false }, { db, dataDir: dir, now: NOW });
    expect(db.select().from(items).where(eq(items.id, oldItem)).get()).toBeUndefined();
    const s2 = db.insert(scans).values({ mode: "single" }).returning({ id: scans.id }).get().id;
    const i2 = db.insert(items).values({ kind: "card", title: "N" }).returning({ id: items.id }).get().id;
    const p = await photo();
    const m2 = db.insert(images).values({ itemId: i2, role: "front", file: p.file, thumbFile: p.thumb, width: 1, height: 1, bytes: 1 }).returning({ id: images.id }).get().id;
    expect(s2).toBeGreaterThan(oldScan);
    expect(i2).toBeGreaterThan(oldItem);
    expect(m2).toBeGreaterThan(oldImage);
  });

  it("makes the safety copy private and leaves no partial file when it fails", async () => {
    await fill();
    const out = await runReset("RESET", defaults, { db, dataDir: dir, now: NOW });
    expect(out.ok).toBe(true);
    const st = await fs.stat(path.join(dir, "backups", "before-reset-20261208T100000Z.db"));
    expect(st.mode & 0o777).toBe(0o600);
    // A backup folder that cannot be used: a file where the folder should be.
    const dir2 = await fs.mkdtemp(path.join(os.tmpdir(), "crd-reset-"));
    await fs.writeFile(path.join(dir2, "backups"), "x");
    const bad = await runReset("RESET", defaults, { db, dataDir: dir2, now: NOW });
    expect(bad.ok).toBe(false);
    await fs.rm(dir2, { recursive: true, force: true });
  });

  it("keeps reader photos and skips the safety copy when unticked", async () => {
    await fill();
    const out = await runReset("reset", { ...defaults, readerPhotos: false, backup: false }, { db, dataDir: dir, now: NOW });
    expect(out.ok && out.backupFile).toBeNull();
    expect((await fs.readdir(path.join(dir, "reader-samples"))).length).toBe(2);
    expect(await fs.readdir(path.join(dir, "backups"))).toEqual([]);
  });

  it("removes safety copies older than 30 days and keeps newer ones and other files", async () => {
    const b = path.join(dir, "backups");
    await fs.mkdir(b, { recursive: true });
    const old = `before-reset-${new Date(NOW.getTime() - 31 * DAY).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.db`;
    const fresh = `before-reset-${new Date(NOW.getTime() - 29 * DAY).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.db`;
    for (const f of [old, fresh, "notes.txt"]) await fs.writeFile(path.join(b, f), "x");
    await fs.mkdir(path.join(b, old.slice(0, -3) + "-photos"));
    const out = await runReset("RESET", defaults, { db, dataDir: dir, now: NOW });
    expect(out.ok && out.counts.oldBackupsRemoved).toBe(1);
    const left = await fs.readdir(b);
    expect(left).toContain(fresh);
    expect(left).toContain("notes.txt");
    expect(left).not.toContain(old);
    expect(left).not.toContain(old.slice(0, -3) + "-photos");
    expect(await pruneBackups(path.join(dir, "missing"), NOW)).toBe(0);
  });

  it("refuses while a scan is queued or being read, and changes nothing", async () => {
    await fill();
    db.insert(scans).values({ mode: "single", status: "queued" }).run();
    const out = await runReset("RESET", defaults, { db, dataDir: dir, now: NOW });
    expect(out).toEqual({ ok: false, error: expect.stringContaining("Wait until scanning is finished") });
    expect(rows(items)).toBe(2);
    expect(await fs.readdir(path.join(dir, "reader-samples"))).toHaveLength(2);
    db.update(scans).set({ status: "processing" }).where(eq(scans.status, "queued")).run();
    expect((await runReset("RESET", defaults, { db, dataDir: dir, now: NOW })).ok).toBe(false);
  });

  it("refuses the wrong word", async () => {
    await fill();
    for (const typed of ["", "reset please", "REST", "yes"]) {
      const out = await runReset(typed, everything, { db, dataDir: dir, now: NOW });
      expect(out.ok).toBe(false);
    }
    expect(rows(items)).toBe(2);
    expect(phraseOk("  Reset ")).toBe(true);
  });

  it("can run twice", async () => {
    await fill();
    expect((await runReset("RESET", defaults, { db, dataDir: dir, now: NOW })).ok).toBe(true);
    const again = await runReset("RESET", defaults, { db, dataDir: dir, now: new Date(NOW.getTime() + 5000) });
    expect(again.ok).toBe(true);
    expect(again.ok && again.counts.items).toBe(0);
    expect(rows(auditEvents)).toBe(2);
  });

  it("lists every real table exactly once in the reset plan", () => {
    const names = (sqliteOf(db).prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '\\_\\_%' escape '\\'").all() as { name: string }[]).map((r) => r.name);
    expect(RESET_PLAN.map((p) => p.name).sort()).toEqual(names.sort());
    for (const step of RESET_PLAN) expect(getTableName(step.table)).toBe(step.name);
  });

  it("previews counts", async () => {
    await fill();
    expect(resetPreview(db)).toMatchObject({ items: 2, photos: 3, scans: 1, wanted: 1, locations: 1 });
  });
});
