import fs from "node:fs/promises";
import path from "node:path";
import type Database from "better-sqlite3";
import { count, inArray, notInArray } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { getDb, type Db } from "@/db";
import {
  auditEvents, bulkOps, cardSets, catalogCards, catalogSources, checklistEntries, collectionSnapshots, images, items,
  locations, outsideCache, outsideState, outsideUsage, playerFacts, scans, valuations, wantedCards,
  alertState, authState, connectionKeys, loginAttempts, ownerSettings, SECURITY_AUDIT_EVENTS,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit/store";
import { env } from "@/lib/env";
import { deleteStored, uploadsDir } from "@/lib/images/store";
import { errorKind, log } from "@/lib/log";

/** The word the owner types to run a full reset. */
export const RESET_WORD = "RESET";
/** Safety copies older than this many days are removed at the next reset. */
export const BACKUP_KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const BACKUP_NAME = /^before-reset-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z(?:-\d+)?\.db$/;

export type ResetOptions = {
  /** Photos kept for checking the reader (DATA_DIR/reader-samples). */
  readerPhotos: boolean;
  /** Stored catalog answers, set lists and player facts. */
  catalog: boolean;
  /** Storage locations. */
  locations: boolean;
  /** Copy the database to DATA_DIR/backups first. */
  backup: boolean;
};

export type ResetCounts = {
  items: number; photos: number; scans: number; valuations: number; snapshots: number;
  undoEntries: number; activity: number; wanted: number;
  readerFiles: number; catalogRows: number; locations: number;
  filesRemoved: number; oldBackupsRemoved: number;
};

export type ResetResult =
  | { ok: true; counts: ResetCounts; options: ResetOptions; backupFile: string | null; warning: string | null }
  | { ok: false; error: string };

export const DEFAULT_OPTIONS: ResetOptions = { readerPhotos: false, catalog: false, locations: false, backup: true };

export type ResetGroup = "always" | "catalog" | "locations" | "kept";
export type ResetStep = { name: string; table: SQLiteTable; group: ResetGroup; restart: boolean };

/**
 * Every table in the database, once. Rows are deleted in this order (children
 * before parents). "kept" tables are never touched. Counters of items, images
 * and scans are NOT restarted, so an old id is never given to a new card or
 * scan (reader sample photos are named by scan id). A test checks that this
 * list matches the real tables exactly.
 */
export const RESET_PLAN: readonly ResetStep[] = [
  { name: "images", table: images, group: "always", restart: false },
  { name: "valuations", table: valuations, group: "always", restart: true },
  { name: "collection_snapshots", table: collectionSnapshots, group: "always", restart: false },
  { name: "wanted_cards", table: wantedCards, group: "always", restart: true },
  { name: "items", table: items, group: "always", restart: false },
  { name: "scans", table: scans, group: "always", restart: false },
  { name: "bulk_ops", table: bulkOps, group: "always", restart: true },
  { name: "audit_events", table: auditEvents, group: "always", restart: false },
  { name: "checklist_entries", table: checklistEntries, group: "catalog", restart: true },
  { name: "card_sets", table: cardSets, group: "catalog", restart: true },
  { name: "catalog_sources", table: catalogSources, group: "catalog", restart: true },
  { name: "catalog_cards", table: catalogCards, group: "catalog", restart: true },
  { name: "outside_cache", table: outsideCache, group: "catalog", restart: false },
  { name: "player_facts", table: playerFacts, group: "catalog", restart: false },
  { name: "locations", table: locations, group: "locations", restart: true },
  { name: "owner_settings", table: ownerSettings, group: "kept", restart: false },
  { name: "auth_state", table: authState, group: "kept", restart: false },
  { name: "login_attempts", table: loginAttempts, group: "kept", restart: false },
  { name: "outside_usage", table: outsideUsage, group: "kept", restart: false },
  { name: "outside_state", table: outsideState, group: "kept", restart: false },
  { name: "connection_keys", table: connectionKeys, group: "kept", restart: false },
  { name: "alert_state", table: alertState, group: "kept", restart: false },
];

/** The raw SQLite handle behind a drizzle database (needed for backup, VACUUM and counters). */
export function sqliteOf(db: Db): Database.Database {
  return (db as unknown as { $client: Database.Database }).$client;
}

/** True when the typed word is RESET (case and outer spaces do not matter). */
export function phraseOk(typed: string): boolean {
  return typed.trim().toUpperCase() === RESET_WORD;
}

const n = (v: number | undefined) => v ?? 0;

/** What is there now, for the page that asks. */
export function resetPreview(db: Db = getDb()): { items: number; photos: number; scans: number; valuations: number; undoEntries: number; activity: number; wanted: number; catalogRows: number; locations: number } {
  const c = (t: SQLiteTable) => n(db.select({ n: count() }).from(t).get()?.n);
  return {
    items: c(items), photos: c(images), scans: c(scans), valuations: c(valuations), undoEntries: c(bulkOps),
    activity: n(db.select({ n: count() }).from(auditEvents).where(notInArray(auditEvents.event, [...SECURITY_AUDIT_EVENTS])).get()?.n), wanted: c(wantedCards),
    catalogRows: c(catalogCards) + c(catalogSources) + c(outsideCache) + c(playerFacts) + c(cardSets) + c(checklistEntries),
    locations: c(locations),
  };
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/** Removes safety copies older than 30 days. Names come from reading the fixed folder. Returns how many went. */
export async function pruneBackups(dir: string, now: Date): Promise<number> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    const m = BACKUP_NAME.exec(name);
    if (!m) continue;
    const at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (now.getTime() - at <= BACKUP_KEEP_DAYS * DAY_MS) continue;
    try {
      await fs.rm(path.join(dir, name), { force: true });
      // The photos kept with this copy go with it.
      await fs.rm(path.join(dir, `${name.slice(0, -3)}-photos`), { recursive: true, force: true });
      removed += 1;
    } catch {
      // Tried again at the next reset.
    }
  }
  return removed;
}

async function freeBackupName(dir: string, now: Date): Promise<string> {
  const base = `before-reset-${stamp(now)}`;
  for (let i = 0; i < 100; i++) {
    const name = i === 0 ? `${base}.db` : `${base}-${i}.db`;
    if (await fs.access(path.join(dir, name)).then(() => false, () => true)) return name;
  }
  throw new Error("no free name");
}

/**
 * Keeps every photo file in uploads/ in the folder: a hard link (no extra
 * space, and the data stays when the original name is deleted), or a plain
 * copy when a link is not possible. Throws when a file cannot be kept.
 */
async function keepPhotos(from: string, to: string): Promise<void> {
  let names: string[];
  try {
    names = await fs.readdir(from, { withFileTypes: true }).then((es) => es.filter((e) => e.isFile()).map((e) => e.name));
  } catch {
    return;
  }
  await fs.mkdir(to, { recursive: true, mode: 0o700 });
  for (const name of names) {
    const src = path.join(from, name);
    const dst = path.join(to, name);
    try {
      await fs.link(src, dst);
    } catch {
      await fs.copyFile(src, dst);
    }
  }
}

async function clearFolderFiles(dir: string): Promise<number> {
  let names: string[];
  try {
    names = await fs.readdir(dir, { withFileTypes: true }).then((es) => es.filter((e) => e.isFile()).map((e) => e.name));
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    try {
      await fs.rm(path.join(dir, name), { force: true });
      removed += 1;
    } catch {
      // Left in place.
    }
  }
  return removed;
}

/**
 * The full reset. Refuses while a scan is queued or being read. Order:
 * safety copy (SQLite's own backup), one transaction for every table delete
 * (children before parents), then the files, then the counters, the activity
 * entry and a VACUUM so the erased data is gone from the database file.
 * Never touches the password and sign-in tables, outside call counters,
 * connection keys or alert state. Safe to run twice.
 */
export async function runReset(
  typed: string, options: ResetOptions,
  deps: { db?: Db; dataDir?: string; now?: Date; who?: { ip: string; deviceId: string | null } } = {},
): Promise<ResetResult> {
  if (!phraseOk(typed)) return { ok: false, error: `Type the word ${RESET_WORD} to go on. Nothing was changed.` };
  const db = deps.db ?? getDb();
  const dataDir = deps.dataDir ?? path.resolve(env().DATA_DIR);
  const now = deps.now ?? new Date();
  const client = sqliteOf(db);

  const busy = () => n(db.select({ n: count() }).from(scans).where(inArray(scans.status, ["queued", "processing"])).get()?.n) > 0;
  const WAIT = { ok: false, error: "Wait until scanning is finished, then try again. Nothing was changed." } as const;
  if (busy()) return WAIT;

  const backupDir = path.join(dataDir, "backups");
  let backupFile: string | null = null;
  let oldBackupsRemoved = 0;
  let partial: string | null = null;
  let photosPartial: string | null = null;
  try {
    await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });
    if (options.backup) {
      const name = await freeBackupName(backupDir, now);
      partial = path.join(backupDir, name);
      // Created private (mode 600) before any data is written into it.
      await (await fs.open(partial, "wx", 0o600)).close();
      await client.backup(partial);
      // Photos are kept too, so a restore has them. Done before anything is erased.
      photosPartial = path.join(backupDir, `${name.slice(0, -3)}-photos`);
      await keepPhotos(uploadsDir(), photosPartial);
      backupFile = name;
      partial = null;
      photosPartial = null;
    }
    // Old copies go only after the new one worked.
    oldBackupsRemoved = await pruneBackups(backupDir, now);
  } catch (err) {
    log.error("reset_backup_failed", { error: errorKind(err) });
    if (partial) await fs.rm(partial, { force: true }).catch(() => undefined);
    if (photosPartial) await fs.rm(photosPartial, { recursive: true, force: true }).catch(() => undefined);
    return { ok: false, error: "The safety copy could not be made, so nothing was erased." };
  }

  let done: { counts: Omit<ResetCounts, "readerFiles" | "filesRemoved" | "oldBackupsRemoved">; files: string[] } | "busy";
  try {
    done = db.transaction((tx) => {
      const t = tx as unknown as Db;
      if (n(t.select({ n: count() }).from(scans).where(inArray(scans.status, ["queued", "processing"])).get()?.n) > 0) return "busy" as const;
      const files = t.select({ file: images.file, original: images.originalFile }).from(images).all()
        .flatMap((r) => (r.original ? [r.file, r.original] : [r.file]));
      const on = (g: ResetGroup) => g === "always" || (g === "catalog" && options.catalog) || (g === "locations" && options.locations);
      const removed: Record<string, number> = {};
      const reset = client.prepare("DELETE FROM sqlite_sequence WHERE name = ?");
      for (const step of RESET_PLAN) {
        if (!on(step.group)) continue;
        // The sign-in and password events stay in the activity log.
        removed[step.name] = step.name === "audit_events"
          ? t.delete(auditEvents).where(notInArray(auditEvents.event, [...SECURITY_AUDIT_EVENTS])).run().changes
          : t.delete(step.table).run().changes;
        // Counter names come from the fixed plan above and are passed as values.
        if (step.restart) reset.run(step.name);
      }
      const r = (k: string) => removed[k] ?? 0;
      const counts = {
        photos: r("images"), valuations: r("valuations"), snapshots: r("collection_snapshots"), wanted: r("wanted_cards"),
        items: r("items"), scans: r("scans"), undoEntries: r("bulk_ops"), activity: r("audit_events"),
        catalogRows: r("checklist_entries") + r("card_sets") + r("catalog_sources") + r("catalog_cards") + r("outside_cache") + r("player_facts"),
        locations: r("locations"),
      };
      return { counts, files };
    }, { behavior: "immediate" });
  } catch (err) {
    log.error("reset_failed", { error: errorKind(err) });
    return { ok: false, error: "Something went wrong. Nothing was erased. Try again." };
  }
  if (done === "busy") return WAIT;

  // The database is clean; now the files. A file that cannot go is left for the daily photo cleanup.
  let filesRemoved = 0;
  for (const f of new Set(done.files)) {
    try {
      await deleteStored(f);
      filesRemoved += 1;
    } catch {
      // Left for the daily cleanup of photos with no database row.
    }
  }
  const readerFiles = options.readerPhotos ? await clearFolderFiles(path.join(dataDir, "reader-samples")) : 0;

  const counts: ResetCounts = { ...done.counts, readerFiles, filesRemoved, oldBackupsRemoved };
  const ticked = [
    options.readerPhotos ? "reader photos" : null, options.catalog ? "catalog answers" : null,
    options.locations ? "locations" : null, options.backup ? "safety copy" : null,
  ].filter(Boolean).join(", ") || "none";
  recordAudit({
    event: "reset_all", outcome: "ok", ip: deps.who?.ip ?? "unknown", deviceId: deps.who?.deviceId ?? null,
    detail: `${counts.items} ${counts.items === 1 ? "item" : "items"}, ${counts.photos} ${counts.photos === 1 ? "photo" : "photos"}, ${counts.scans} ${counts.scans === 1 ? "scan" : "scans"} erased. Also ticked: ${ticked}`,
  }, { db, now });

  let warning: string | null = null;
  try {
    client.pragma("wal_checkpoint(TRUNCATE)");
    client.exec("VACUUM");
    client.pragma("wal_checkpoint(TRUNCATE)");
  } catch (err) {
    log.warn("reset_vacuum_failed", { error: errorKind(err) });
    warning = "Everything was erased, but the database file could not be shrunk right now. Old data may still sit unused inside the file until the next clean up.";
  }
  return { ok: true, counts, options, backupFile, warning };
}

// Used by tests to know the file name rule.
export const isBackupName = (name: string) => BACKUP_NAME.test(name);
