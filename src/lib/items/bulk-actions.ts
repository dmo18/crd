"use server";

import { revalidatePath } from "next/cache";
import { undoLine, type UndoDone } from "./undo-line";
import { z } from "zod";
import { auditThisRequest } from "@/lib/audit/request";
import { requireOwner } from "@/lib/auth/guard";
import { errorKind, log } from "@/lib/log";
import { purgeItems, purgeSelection, restoreItems } from "./bin";
import { itemLabel } from "@/lib/audit/subjects";
import { refreshGuideQuietly } from "@/lib/valuation/guide/apply";
import {
  applyBulk, binIds, MAX_BULK_IDS, parseAction, parseSelection, previewBulk, previewForGood, selectionIdsForPurge, undoBulk, type BulkPreview,
} from "./bulk";

type Fail = { error: string };
const FAILED: Fail = { error: "Something went wrong. Nothing was changed. Try again." };

const requestSchema = z.object({ selection: z.unknown(), action: z.unknown() });
const opIdSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const idsSchema = z.array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER))
  .min(1, "Select at least one item first.")
  .max(MAX_BULK_IDS, `Pick up to ${MAX_BULK_IDS} items at a time.`);

const items = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "item" : "items"}`;

/** `changed`: the items the change touched; only their guide prices are brought up to date. */
function revalidateAll(changed: number[] = []) {
  try {
    refreshGuideQuietly(changed);
  } catch (err) {
    log.warn("guide_fill_failed", { error: errorKind(err) });
  }
  for (const p of ["/", "/items", "/review", "/scans", "/manage", "/manage/deleted"]) revalidatePath(p);
}

function readRequest(input: unknown) {
  const r = requestSchema.safeParse(input);
  if (!r.success) return { error: "That change could not be read. Try again." } as Fail;
  const selection = parseSelection(r.data.selection);
  if ("error" in selection) return selection;
  const action = parseAction(r.data.action);
  if ("error" in action) return action;
  return { selection, action };
}

/** Step one: how many items would change, with a few before and after samples. Changes nothing. */
export async function previewBulkAction(input: unknown): Promise<BulkPreview | Fail> {
  await requireOwner();
  const req = readRequest(input);
  if ("error" in req) return req;
  try {
    return previewBulk(req.selection, req.action);
  } catch (err) {
    log.error("bulk_preview_failed", { error: errorKind(err) });
    return { error: "Something went wrong. Try again." };
  }
}

/** Step two: makes the change to every selected item in one go, or to none. */
export async function applyBulkAction(input: unknown): Promise<{ changed: number; opId: number; summary: string } | Fail> {
  await requireOwner();
  const req = readRequest(input);
  if ("error" in req) return req;
  let result: Awaited<ReturnType<typeof applyBulk>>;
  try {
    result = applyBulk(req.selection, req.action);
  } catch (err) {
    log.error("bulk_apply_failed", { error: errorKind(err) });
    return FAILED;
  }
  if ("error" in result) return result;
  await auditThisRequest(req.action.type === "delete" ? "bulk_delete" : "bulk_edit", "ok", result.summary);
  revalidateAll(result.ids);
  return { changed: result.changed, opId: result.opId, summary: result.summary };
}

/** Undoes the latest bulk change, for items not edited since. */
export async function undoBulkAction(opId: unknown): Promise<UndoDone | Fail> {
  await requireOwner();
  const id = opIdSchema.safeParse(opId);
  if (!id.success) return { error: "This change can no longer be undone." };
  let result: Awaited<ReturnType<typeof undoBulk>>;
  try {
    result = undoBulk(id.data);
  } catch (err) {
    log.error("bulk_undo_failed", { error: errorKind(err) });
    return FAILED;
  }
  if ("error" in result) return result;
  await auditThisRequest("bulk_undo", "ok", `${result.summary}. ${undoLine(result)}`);
  revalidateAll(result.ids);
  return { restored: result.restored, removed: result.removed, skipped: result.skipped, kind: result.kind };
}

/** Recently deleted: puts the chosen items back in the collection. */
export async function restoreItemsAction(ids: unknown): Promise<{ restored: number } | Fail> {
  await requireOwner();
  const r = idsSchema.safeParse(ids);
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Select the items again." };
  let restored: number;
  try {
    restored = restoreItems(r.data);
  } catch (err) {
    log.error("bulk_restore_failed", { error: errorKind(err) });
    return FAILED;
  }
  if (restored > 0) await auditThisRequest("bulk_restore", "ok", items(restored));
  revalidateAll(r.data);
  return { restored };
}

/** Recently deleted: removes the chosen items for good, with their photos. */
export async function purgeItemsAction(ids: unknown): Promise<{ removed: number } | Fail> {
  await requireOwner();
  const r = idsSchema.safeParse(ids);
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Select the items again." };
  return purge(r.data);
}

/** Step one for "all matching": the count and the fingerprint the delete must send back. Changes nothing. */
export async function previewForGoodAction(selection: unknown): Promise<{ count: number; fingerprint: string } | Fail> {
  await requireOwner();
  const sel = parseSelection(selection);
  if ("error" in sel) return sel;
  try {
    return previewForGood(sel);
  } catch (err) {
    log.error("purge_preview_failed", { error: errorKind(err) });
    return FAILED;
  }
}

/**
 * "Delete for good" from Manage or Review: removes the selected items for
 * good, live or in the bin, with photos, history and undo entries.
 */
export async function deleteForGoodAction(selection: unknown): Promise<{ removed: number } | Fail> {
  await requireOwner();
  const sel = parseSelection(selection);
  if ("error" in sel) return sel;
  let removed: number | Fail;
  try {
    // The list is worked out and deleted in one transaction.
    removed = await purgeSelection((db) => {
      const ids = selectionIdsForPurge(sel, db);
      if ("error" in ids) return ids;
      return ids.length === 0 ? { error: "Those items are not there any more. Nothing was changed." } : ids;
    });
  } catch (err) {
    log.error("purge_select_failed", { error: errorKind(err) });
    return FAILED;
  }
  if (typeof removed !== "number") return removed;
  if (removed > 0) await auditThisRequest("bulk_purge", "ok", `deleted for good, ${items(removed)}`);
  revalidateAll();
  return { removed };
}

/** The item page: removes one item for good, live or in the bin. */
export async function deleteOneForGoodAction(id: unknown): Promise<{ removed: number } | Fail> {
  await requireOwner();
  const r = opIdSchema.safeParse(id);
  if (!r.success) return { error: "That item could not be found." };
  const label = itemLabel(r.data);
  const out = await purge([r.data], "deleted for good, ", true, label);
  if ("removed" in out && out.removed === 0) return { error: "That item is not there any more." };
  return out;
}

/** Recently deleted: removes everything in the bin for good. */
export async function emptyBinAction(): Promise<{ removed: number } | Fail> {
  await requireOwner();
  return purge(binIds(), "emptied the bin, ");
}

async function purge(ids: number[], prefix = "", anyItem = false, label?: string): Promise<{ removed: number } | Fail> {
  let removed: number;
  try {
    removed = await purgeItems(ids, undefined, anyItem);
  } catch (err) {
    log.error("bin_purge_failed", { error: errorKind(err) });
    return FAILED;
  }
  if (removed > 0) await auditThisRequest("bulk_purge", "ok", label ? `${prefix}${label}` : `${prefix}${items(removed)}`);
  revalidateAll();
  return { removed };
}
