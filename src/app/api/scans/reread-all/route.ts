import { guardApi } from "@/lib/auth/guard";
import { startRereadAll } from "@/lib/scans/reread";

/**
 * "Read all again": queues Read again for every scan whose cards all still
 * are as the reader left them. Owner session and same origin (guardApi). Each
 * scan gets its own Undo in Manage.
 */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const result = await startRereadAll();
  return Response.json({ started: result.started, skipped: result.skipped }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
