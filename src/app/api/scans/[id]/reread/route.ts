import { z } from "zod";
import { guardApi } from "@/lib/auth/guard";
import { startReread } from "@/lib/scans/reread";

const idSchema = z.coerce.number().int().positive().max(2_000_000_000);

/**
 * "Read again": reads a scan's stored photos once more and replaces its cards
 * that are still as the reader left them. Owner session and same origin (guardApi). The
 * reading runs in the background queue; one Undo in Manage takes it back.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return Response.json({ error: "Scan not found." }, { status: 404 });
  const result = await startReread(id.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ started: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
