"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { SAVED_EVENT } from "./scan-store";

/**
 * "Read all again": every scan whose cards are all still as the reader left them
 * is read once more with the latest reader. Asks first. Nothing the owner
 * confirmed or changed is touched; each scan has its own Undo in Manage.
 */
export function ReadAllAgainButton({ count }: { count: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const scansWord = count === 1 ? "1 scan" : `${count} scans`;

  async function go() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/scans/reread-all", { method: "POST", signal: AbortSignal.timeout(120_000) });
      const data = (await res.json().catch(() => null)) as { started?: unknown; skipped?: unknown } | null;
      if (res.ok && typeof data?.started === "number") {
        const skipped = typeof data.skipped === "number" && data.skipped > 0 ? ` ${data.skipped === 1 ? "1 scan was" : `${data.skipped} scans were`} left as they are.` : "";
        setMessage(`${data.started === 1 ? "1 scan is" : `${data.started} scans are`} being read again.${skipped} Undo is under Manage.`);
        setAsking(false);
        window.dispatchEvent(new Event(SAVED_EVENT));
        router.refresh();
      } else {
        setProblem("Could not read again. Please try later.");
      }
    } catch {
      setProblem("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm">
          {scansWord === "1 scan" ? "1 scan has" : `${scansWord} have`} cards you have not checked or changed yet. The latest reader can read them again.
        </p>
        <Button variant="secondary" onClick={() => { setAsking(true); setMessage(null); }}>Read all again</Button>
        {message ? <p role="status" className="text-sm text-muted">{message}</p> : null}
        {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        Read {scansWord} again with the latest reader? Their cards are replaced by the new reading.
        Nothing you confirmed or changed is touched. Each scan can be undone under Manage.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void go()} disabled={busy}>{busy ? "Starting" : `Read ${scansWord} again`}</Button>
        <Button variant="secondary" onClick={() => { setAsking(false); setProblem(null); }} disabled={busy}>Cancel</Button>
      </div>
      {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
    </div>
  );
}
