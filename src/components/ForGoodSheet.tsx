"use client";

import { useEffect, useRef, useState } from "react";
import { Button, SHEET_CLASS, SHEET_FOOT_CLASS, SHEET_HEAD_CLASS } from "@/components/ui";

const FOR_GOOD_SHEET = `${SHEET_CLASS.replace("border-border/70", "border-danger/40")} open:flex`;

const items = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "item" : "items"}`;

/**
 * "Delete for good": a sheet with two steps. Step one says what is erased,
 * step two asks again. `run` does the work on the server.
 */
export function ForGoodSheet({ count, run, onClose, onDone }: {
  count: number;
  run: () => Promise<{ removed: number } | { error: string }>;
  onClose: () => void;
  onDone: (removed: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const what = count === 1 ? "this card" : items(count);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const r = await run();
      if ("error" in r) setError(r.error);
      else onDone(r.removed);
    } catch {
      setError("Could not reach the server. Nothing was changed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="forgood-title" onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }}
      className={FOR_GOOD_SHEET}>
      <div className={SHEET_HEAD_CLASS}>
        <h2 id="forgood-title" className="text-lg font-semibold tracking-tight text-danger">Delete for good</h2>
      </div>
      <div className="flex flex-col gap-3 overflow-y-auto p-4">
        {step === 1 ? (
          <>
            <p className="text-base">This erases {what} completely:</p>
            <ul className="list-disc pl-6 text-base">
              <li>the card record{count === 1 ? "" : "s"}</li>
              <li>all {count === 1 ? "its" : "their"} photos</li>
              <li>{count === 1 ? "its" : "their"} value history and Manage history</li>
            </ul>
            <p className="rounded-control bg-surface-2 px-3 py-2 text-sm text-muted shadow-recessed">It does not go to Recently deleted.</p>
            <div className="flex flex-col gap-2">
              <Button type="button" variant="danger" onClick={() => setStep(2)}>Go on</Button>
              <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>Cancel</Button>
            </div>
          </>
        ) : (
          <>
            <p role="alert" className="text-base font-bold text-danger">Delete {what} for good? This can not be undone.</p>
            {error ? <p role="alert" className="rounded-control border border-danger/30 bg-danger-soft p-3 text-sm text-danger">{error}</p> : null}
            <div className="flex flex-col gap-2">
              <Button type="button" variant="danger" disabled={busy} onClick={() => void go()}>{busy ? "Deleting" : `Yes, delete ${count === 1 ? "it" : items(count)} for good`}</Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => ref.current?.close()}>No, keep {count === 1 ? "it" : "them"}</Button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
