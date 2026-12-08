import fs from "node:fs/promises";
import path from "node:path";
import type Database from "better-sqlite3";
import { count, inArray } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { getDb, type Db } from "@/db";
import {
  auditEvents, bulkOps, cardSets, catalogCards, catalogSources, checklistEntries, collectionSnapshots, images, items,
  locations, outsideCache, playerFacts, scans, valuations, wantedCards,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit/store";
import { env } from "@/lib/env";
import { deleteStored } from "@/lib/images/store";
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
  | { ok: true; counts: ResetCounts; options: ResetOptions; backupFile: string | null }
  | { ok: false; error: string };

export const DEFAULT_OPTIONS: ResetOptions = { readerPhotos: true, catalog: false, locations: false, backup: true };

/** Tables whose AUTOINCREMENT counter restarts, by option. */
const ALWAYS_TABLES = ["items", "images", "scans", "valuations", "bulk_ops", "audit_events", "wanted_cards"] as const;
const CATALOG_TABLES = ["catalog_cards", "catalog_sources", "card_sets", "checklist_entries"] as const;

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
    activity: c(auditEvents), wanted: c(wantedCards),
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
  try {
    await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });
    oldBackupsRemoved = await pruneBackups(backupDir, now);
    if (options.backup) {
      const name = await freeBackupName(backupDir, now);
      await client.backup(path.join(backupDir, name));
      await fs.chmod(path.join(backupDir, name), 0o600).catch(() => undefined);
      backupFile = name;
    }
  } catch (err) {
    log.error("reset_backup_failed", { error: errorKind(err) });
    return { ok: false, error: "The safety copy could not be made, so nothing was erased." };
  }

  let done: { counts: Omit<ResetCounts, "readerFiles" | "filesRemoved" | "oldBackupsRemoved">; files: string[] } | "busy";
  try {
    done = db.transaction((tx) => {
      const t = tx as unknown as Db;
      if (n(t.select({ n: count() }).from(scans).where(inArray(scans.status, ["queued", "processing"])).get()?.n) > 0) return "busy" as const;
      const files = t.select({ file: images.file, original: images.originalFile }).from(images).all()
        .flatMap((r) => (r.original ? [r.file, r.original] : [r.file]));
      const del = (table: SQLiteTable) => t.delete(table).run().changes;
      const counts = {
        photos: del(images), valuations: del(valuations), snapshots: del(collectionSnapshots),
        wanted: del(wantedCards), items: del(items), scans: del(scans), undoEntries: del(bulkOps), activity: del(auditEvents),
        catalogRows: 0, locations: 0,
      };
      const tables: string[] = [...ALWAYS_TABLES];
      if (options.catalog) {
        counts.catalogRows = del(checklistEntries) + del(cardSets) + del(catalogSources) + del(catalogCards) + del(outsideCache) + del(playerFacts);
        tables.push(...CATALOG_TABLES);
      }
      if (options.locations) {
        counts.locations = del(locations);
        tables.push("locations");
      }
      // Counters start again at 1. Names are fixed words above, passed as values.
      const reset = client.prepare("DELETE FROM sqlite_sequence WHERE name = ?");
      for (const name of tables) reset.run(name);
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
    detail: `${counts.items} items, ${counts.photos} photos, ${counts.scans} scans erased. Also ticked: ${ticked}`,
  }, { db, now });

  try {
    client.pragma("wal_checkpoint(TRUNCATE)");
    client.exec("VACUUM");
    client.pragma("wal_checkpoint(TRUNCATE)");
  } catch (err) {
    log.warn("reset_vacuum_failed", { error: errorKind(err) });
  }
  return { ok: true, counts, options, backupFile };
}

// Used by tests to know the file name rule.
export const isBackupName = (name: string) => BACKUP_NAME.test(name);
