import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { bulkOps, CATALOG_FIELDS, images, items, scans, type ImageRow, type Item, type ValueSource } from "@/db/schema";
import { isFilled, parseFieldSources, parseFirstSuggestion, type UncutPhoto } from "@/lib/catalog/sources";
import { readForRecognition } from "@/lib/images/store";
import { holdIfDuplicate } from "@/lib/items/duplicates";
import { notDeleted } from "@/lib/items/live";
import { pruneOps } from "@/lib/items/bulk";
import { errorKind, log } from "@/lib/log";
import { getRecognizer } from "@/lib/recognition";
import type { RecognitionPhoto, Recognizer } from "@/lib/recognition/types";
import { cutManyCards, enqueueJob, insertRecognized, queueOrder, RECOGNITION_DEADLINE_MS, withDeadline } from "./process";
import { keepReaderSamples } from "./samples";
import { refreshGuideQuietly } from "@/lib/valuation/guide/apply";

/**
 * "Read again" (Task 11): a scan whose cards ALL are still as the reader left
 * them (waiting in Review or filed by the reader itself, never touched by the owner),
 * is read once more from its stored photos with the current reader. The waiting
 * cards are replaced by the new reading; nothing is ever lost, because the old
 * cards go to Recently deleted and one entry in the Manage history (bulk_ops)
 * lets one Undo put them, their photos and the scan's counts back exactly.
 */

export const REREAD_NOT_FOUND = "Scan not found.";
export const REREAD_BUSY = "This scan is waiting or being read right now. Try again when it is done.";
export const REREAD_FAILED_SCAN = "This scan did not work the first time. Use Retry on it instead.";
export const REREAD_NOTHING = "This scan has no cards to read again.";
export const REREAD_TOUCHED = "Some cards of this scan were already confirmed or changed by you. Read again only works when every card of the scan is still as the reader left it.";
export const REREAD_PHOTOS_GONE = "The photos of this scan are gone, so it cannot be read again.";
export const REREAD_NONE_FOUND = "The reader found no card this time, so the cards were left as they are.";
export const REREAD_CHANGED = "A card of this scan was changed while it was read again, so nothing was replaced.";
export const REREAD_UNDO_HELP = "Undo is under Manage.";

/**
 * A card the owner has not touched. What this uses, and nothing else:
 * - status is still the reader's own: needs_review, or confirmed when the
 *   reader filed it by itself; never sold or removed; not in Recently deleted;
 * - updatedAt is still its createdAt (every edit, confirm, catalog pick or
 *   merge by the owner writes updatedAt; the scan itself does not);
 * - every filled catalog field is still marked `reading` or `checklist` in
 *   fieldSources (a field with no mark, or marked `owner`, was typed by the owner).
 */
export function untouchedByOwner(item: Item): boolean {
  if (item.deletedAt != null || (item.status !== "needs_review" && item.status !== "confirmed")) return false;
  if (item.updatedAt.getTime() !== item.createdAt.getTime()) return false;
  const marks = parseFieldSources(item.fieldSources);
  return CATALOG_FIELDS.every((f) => !isFilled(item[f]) || (marks?.[f] != null && marks[f] !== "owner"));
}

type Fail = { ok: false; status: 404 | 409 | 410; error: string };

type Plan = { scan: typeof scans.$inferSelect; old: Item[]; photos: ImageRow[] };

/** The checks that need no reading: the scan, its cards and its photo rows. */
function plan(scanId: number, db: Db, checkQueue: boolean): Plan | Fail {
  const scan = db.select().from(scans).where(eq(scans.id, scanId)).get();
  if (!scan) return { ok: false, status: 404, error: REREAD_NOT_FOUND };
  if (scan.status === "queued" || scan.status === "processing" || (checkQueue && queueOrder().includes(scanId))) return { ok: false, status: 409, error: REREAD_BUSY };
  if (scan.status === "failed") return { ok: false, status: 409, error: REREAD_FAILED_SCAN };
  // Every card of the scan that is not in Recently deleted, whatever its status: a sold or removed card counts as touched.
  const old = db.select().from(items).where(and(eq(items.scanId, scanId), notDeleted)).orderBy(asc(items.id)).all();
  if (old.length === 0) return { ok: false, status: 409, error: REREAD_NOTHING };
  if (!old.every(untouchedByOwner)) return { ok: false, status: 409, error: REREAD_TOUCHED };
  // The scan's own photos: the uncut originals, which a one card scan hands to its card. A many cards scan's cut-outs (role crop or back) belong to their cards and are not read.
  const where = scan.mode === "multi"
    ? and(eq(images.scanId, scanId), eq(images.role, "source"), isNull(images.itemId))
    : and(eq(images.scanId, scanId), inArray(images.role, ["front", "back", "source"]), or(isNull(images.itemId), inArray(images.itemId, old.map((o) => o.id))));
  const photos = db.select().from(images).where(where).orderBy(asc(images.id)).all();
  if (photos.length === 0) return { ok: false, status: 410, error: REREAD_PHOTOS_GONE };
  return { scan, old, photos };
}

/** "Read again" is offered for this scan (no reading is done to know). */
export function canRereadScan(scanId: number, db: Db = getDb()): boolean {
  return !("error" in plan(scanId, db, true));
}

export type RereadStart = { ok: true } | Fail;

/**
 * Checks everything that can be checked now (including that the photo files
 * exist), then queues the reading behind the scans already waiting. The old
 * cards stay as they are until the new reading is saved.
 */
export async function startReread(scanId: number, deps: { db?: Db; recognizer?: Recognizer; now?: () => Date; deadlineMs?: number } = {}): Promise<RereadStart> {
  const db = deps.db ?? getDb();
  const p = plan(scanId, db, true);
  if ("error" in p) return p;
  try {
    for (const row of p.photos) await readForRecognition(row);
  } catch {
    return { ok: false, status: 410, error: REREAD_PHOTOS_GONE };
  }
  notes().delete(scanId);
  enqueueJob(scanId, async () => { await rereadScan(scanId, deps); }, deps);
  return { ok: true };
}

export type RereadOutcome = { ok: true; opId: number; replaced: number; found: number } | { ok: false; error: string };

// What the last "Read again" of each scan came to, for the Scan activity screen. Lost on a restart, which loses nothing: the cards are what they are.
const holder = globalThis as unknown as { __crdRereadNotes?: Map<number, string> };
function notes(): Map<number, string> {
  holder.__crdRereadNotes ??= new Map();
  return holder.__crdRereadNotes;
}
/** The words about the last "Read again" of a scan, or null. */
export function rereadNote(scanId: number): string | null {
  return notes().get(scanId) ?? null;
}

/** Reads the scan again and replaces its waiting cards. Never throws. Used by the queue; tests call it directly. */
export async function rereadScan(
  scanId: number,
  deps: { db?: Db; recognizer?: Recognizer; now?: () => Date; deadlineMs?: number } = {},
): Promise<RereadOutcome> {
  const db = deps.db ?? getDb();
  const finish = (r: RereadOutcome): RereadOutcome => {
    notes().set(scanId, r.ok ? `Read again: ${r.found === 1 ? "1 card" : `${r.found} cards`} now wait or are filed. ${REREAD_UNDO_HELP}` : r.error);
    return r;
  };
  try {
    // This scan's own job is in the queue now, so only the scan's state and cards can refuse here.
    const planned = plan(scanId, db, false);
    if ("error" in planned) return finish({ ok: false, error: planned.error });
    const { scan, old, photos: photoRows } = planned;
    const recognizer = deps.recognizer ?? getRecognizer();
    const photos: RecognitionPhoto[] = [];
    try {
      for (const row of photoRows) photos.push({ role: row.role as RecognitionPhoto["role"], ...(await readForRecognition(row)) });
    } catch {
      return finish({ ok: false, error: REREAD_PHOTOS_GONE });
    }
    await keepReaderSamples(scanId, photos);
    const work = recognizer.recognize({ mode: scan.mode, photos, hint: scan.hint });
    work.catch(() => undefined);
    const recognized = await withDeadline(work, deps.deadlineMs ?? RECOGNITION_DEADLINE_MS);
    if (recognized.length === 0) return finish({ ok: false, error: REREAD_NONE_FOUND });
    const { crops, backs } = scan.mode === "multi" ? await cutManyCards(recognized, photoRows) : { crops: new Map(), backs: new Map() };
    // A one card scan keeps its photos as they are (already turned and cut by the first reading); what was known about trimming stays.
    const uncut: UncutPhoto[] = scan.mode === "multi" ? [] : (parseFirstSuggestion(old[0]?.firstSuggestion)?.uncut ?? []);
    const valueSource: ValueSource = recognizer.name === "sample" ? "sample" : "ai_estimate";
    const at = (deps.now ?? (() => new Date()))();
    const result = db.transaction((tx): RereadOutcome => {
      // The cards must still be exactly as they were when the reading began.
      const nowOld = tx.select().from(items).where(and(eq(items.scanId, scanId), notDeleted)).orderBy(asc(items.id)).all();
      const same = nowOld.length === old.length && nowOld.every((n, i) => n.id === old[i]!.id && n.updatedAt.getTime() === old[i]!.updatedAt.getTime() && untouchedByOwner(n));
      const scanNow = tx.select({ status: scans.status }).from(scans).where(eq(scans.id, scanId)).get();
      if (!same || scanNow?.status !== "done") return { ok: false, error: REREAD_CHANGED };
      const before = photoRows.map((r) => [r.id, r.itemId, r.role] as const);
      // The old cards go to Recently deleted with the time of this change, as a delete does.
      tx.update(items).set({ deletedAt: at }).where(inArray(items.id, old.map((o) => o.id))).run();
      const made = insertRecognized(tx as unknown as Db, { scanId, locationId: scan.locationId, recognized, crops, backs, uncut, valueSource, at, recognizer: recognizer.name });
      for (const id of made) holdIfDuplicate(id, tx as unknown as Db);
      if (scan.mode !== "multi") {
        // As a first reading does: a one item scan's photos belong to that item, otherwise to the scan.
        const only = recognized.length === 1 ? made[0]! : null;
        const ids = photoRows.map((r) => r.id);
        tx.update(images).set({ itemId: only }).where(inArray(images.id, ids)).run();
        const front = photoRows.find((r) => r.role === "front");
        const back = photoRows.find((r) => r.role === "back");
        if (only && recognized[0]!.swapped && front && back) {
          tx.update(images).set({ role: "back" }).where(eq(images.id, front.id)).run();
          tx.update(images).set({ role: "front" }).where(eq(images.id, back.id)).run();
        }
      }
      tx.update(scans).set({ itemCount: recognized.length, recognizer: recognizer.name }).where(eq(scans.id, scanId)).run();
      const undo = {
        v: 1, kind: "reread" as const,
        items: old.map((o) => [o.id, {}]),
        created: made,
        photos: before,
        scan: { id: scanId, itemCount: scan.itemCount, recognizer: scan.recognizer },
      };
      const op = tx.insert(bulkOps).values({
        at, action: "delete", summary: `Read scan ${scanId} again`, itemCount: old.length, undo: JSON.stringify(undo),
      }).returning({ id: bulkOps.id }).get();
      pruneOps(tx as unknown as Db, at);
      return { ok: true, opId: op.id, replaced: old.length, found: made.length };
    }, { behavior: "immediate" });
    if (result.ok) {
      refreshGuideQuietly(db.select({ id: items.id }).from(items).where(and(eq(items.scanId, scanId), notDeleted)).all().map((r) => r.id), db, at);
    }
    return finish(result);
  } catch (err) {
    log.error("reread_failed", { scanId, error: errorKind(err) });
    return finish({ ok: false, error: "Something went wrong, so the cards were left as they are. Try again." });
  }
}

/**
 * Every scan "Read again" is offered for right now: done, not in the queue,
 * and every card still as the reader left it. Oldest first.
 */
export function rereadableScanIds(db: Db = getDb()): number[] {
  const done = db.select({ id: scans.id }).from(scans).where(eq(scans.status, "done")).orderBy(asc(scans.id)).all();
  return done.map((s) => s.id).filter((id) => canRereadScan(id, db));
}

export type RereadAllStart = { ok: true; started: number; skipped: number };

/**
 * "Read all again": the same as tapping Read again on each scan it is offered
 * for, so every card still as the reader left it is read by the latest reader.
 * Cards the owner confirmed or changed are never touched. Each scan is its own
 * entry in the Manage history, with its own Undo. A scan whose photos are gone
 * is skipped and counted.
 */
export async function startRereadAll(deps: { db?: Db; recognizer?: Recognizer; now?: () => Date; deadlineMs?: number } = {}): Promise<RereadAllStart> {
  const db = deps.db ?? getDb();
  let started = 0;
  let skipped = 0;
  for (const id of rereadableScanIds(db)) {
    const r = await startReread(id, { ...deps, db });
    if (r.ok) started += 1;
    else skipped += 1;
  }
  return { ok: true, started, skipped };
}
