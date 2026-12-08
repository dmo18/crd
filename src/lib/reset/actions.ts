"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requestContext } from "@/lib/audit/request";
import { requireOwner } from "@/lib/auth/guard";
import { runReset, type ResetCounts, type ResetOptions } from "./reset";

const inputSchema = z.strictObject({
  phrase: z.string().max(40),
  readerPhotos: z.boolean(),
  catalog: z.boolean(),
  locations: z.boolean(),
  backup: z.boolean(),
});

export type ResetDone = { counts: ResetCounts; options: ResetOptions; backupFile: string | null; warning: string | null };

/** The full reset. Owner only; the word RESET is checked again here. */
export async function resetEverythingAction(input: unknown): Promise<ResetDone | { error: string }> {
  await requireOwner();
  const r = inputSchema.safeParse(input);
  if (!r.success) return { error: "That could not be read. Nothing was changed." };
  const { phrase, ...options } = r.data;
  let who: { ip: string; deviceId: string | null } | undefined;
  try {
    const ctx = await requestContext();
    who = { ip: ctx.ip, deviceId: ctx.deviceId };
  } catch {
    who = undefined;
  }
  const out = await runReset(phrase, options, { who });
  if (!out.ok) return { error: out.error };
  for (const p of ["/", "/items", "/review", "/scans", "/manage", "/manage/deleted", "/sets", "/locations", "/more", "/more/activity"]) revalidatePath(p);
  return { counts: out.counts, options: out.options, backupFile: out.backupFile, warning: out.warning };
}
