"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { SAVED_EVENT } from "./scan-store";

/**
 * "Read again" for a scan whose cards all still wait in Review. Asks first,
 * because the waiting cards are replaced by a fresh reading. The old cards go
 * to Recently deleted and one Undo in Manage puts everything back.
 */
/** `wide`: a full-width button (on the item page); otherwise a small one (in the scan list). */
export function ReadAgainButton({ scanId, wide }: { scanId: number; wide?: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/scans/${scanId}/reread`, { method: "POST", signal: AbortSignal.timeout(60_000) });
      if (res.ok) {
        setAsking(false);
        window.dispatchEvent(new Event(SAVED_EVENT));
        router.refresh();
      } else {
        const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setProblem(typeof data?.error === "string" && data.error.length <= 300 ? data.error : "Could not read again. Please try later.");
      }
    } catch {
      setProblem("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className={wide ? "flex flex-col gap-1" : "flex flex-col items-start gap-1"}>
        <Button variant="secondary" className={wide ? "w-full" : "px-4 text-[0.8125rem]"} onClick={() => setAsking(true)} aria-label={`Read scan ${scanId} again`}>Read again</Button>
        {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-control bg-surface-2 p-3 shadow-recessed">
      <p className="text-sm">
        Read this scan again with the latest reader? The cards waiting in Review for it are replaced by the new reading.
        Nothing you confirmed or changed is touched. Undo is under Manage.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void go()} disabled={busy}>{busy ? "Starting" : "Read again"}</Button>
        <Button variant="secondary" onClick={() => { setAsking(false); setProblem(null); }} disabled={busy}>Cancel</Button>
      </div>
      {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
    </div>
  );
}
