"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { UndoNotice, type UndoOffer } from "@/components/manage/UndoNotice";
import { ForGoodSheet } from "@/components/ForGoodSheet";
import { ACTION_BAR_CLASS, Badge, Button, Card, SectionTitle } from "@/components/ui";
import { deleteForGoodAction } from "@/lib/items/bulk-actions";
import { confirmReviewItemsAction, deleteReviewItemsAction } from "@/lib/items/review-actions";
import type { ReviewGroupId } from "@/lib/items/review-groups";

export type ReviewRowView = {
  id: number;
  title: string;
  thumb: string | null;
  /** The value line, for example "Est. $4.00" or "No value yet". */
  value: string;
  /** Labels of the fields marked "Check this". */
  check: string[];
  /** Why each marked field is marked, in plain words (empty for older items). */
  checkWhy?: string[];
  reasons: string[];
};

export type ReviewGroupView = { id: ReviewGroupId; title: string; help: string; rows: ReviewRowView[] };

const items = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "item" : "items"}`;

/** "2 need a look first." when the server skipped some, else an empty string. */
function skippedLine(skipped: number, why: string): string {
  return skipped > 0 ? ` ${skipped.toLocaleString("en-US")} ${why}` : "";
}

/** The words after "Confirm selected": what happened, and that Undo takes it back. */
export function confirmedLine(n: number, skipped = 0): string {
  const base = `Confirmed ${n.toLocaleString("en-US")}.${skippedLine(skipped, "need a look first.")}`;
  return `${base} Their Check this marks are cleared. Undo below takes it back.`;
}

/** The words after "Delete selected". */
export function deletedLine(n: number, skipped = 0): string {
  return `Deleted ${items(n)}.${skippedLine(skipped, "not in Review any more, so left alone.")} They are in Recently deleted for 30 days. Undo below brings them back.`;
}

/**
 * Review in three groups, with ticks, "Select all in this group", and
 * "Confirm selected" or "Delete selected" for every ticked item at once.
 * Each is one change in the Manage history, so one Undo takes it back.
 */
export function ReviewGroups({ groups, details, undo }: { groups: ReviewGroupView[]; details: Record<number, ReactNode>; undo: UndoOffer | null }) {
  const router = useRouter();
  const [ticked, setTicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [forGood, setForGood] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = new Set(groups.flatMap((g) => g.rows.map((r) => r.id)));
  // Items that left the list (confirmed or deleted elsewhere) drop out of the selection.
  const selected = ticked.filter((id) => shown.has(id));
  const isTicked = (id: number) => selected.includes(id);
  // "Confirm selected" only ever confirms cards in "Ready to confirm".
  const readyIds = new Set(groups.filter((g) => g.id === "ready").flatMap((g) => g.rows.map((r) => r.id)));
  const canConfirm = selected.every((id) => readyIds.has(id));
  const toggle = (id: number) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  function toggleGroup(g: ReviewGroupView) {
    const ids = g.rows.map((r) => r.id);
    const all = ids.every((id) => selected.includes(id));
    setTicked((t) => (all ? t.filter((x) => !ids.includes(x)) : [...new Set([...t, ...ids])]));
  }

  async function run(kind: "confirm" | "delete") {
    if (selected.length === 0 || busy) return;
    if (kind === "confirm" && !canConfirm) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const r = kind === "confirm"
        ? await confirmReviewItemsAction(selected)
        : await deleteReviewItemsAction(selected);
      if ("error" in r) setError(r.error);
      else {
        setTicked([]);
        setMessage(kind === "confirm" ? confirmedLine(r.changed, r.skipped) : deletedLine(r.changed, r.skipped));
      }
    } catch {
      setError("Could not reach the server. Nothing was changed.");
    } finally {
      setBusy(false);
      setAskDelete(false);
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <UndoNotice offer={undo} message={message} onUndone={() => setMessage(null)} />
      {error ? <p role="alert" className="rounded-control border border-danger/30 bg-danger-soft p-3 text-sm text-danger">{error}</p> : null}

      {groups.map((g) => {
        const allTicked = g.rows.length > 0 && g.rows.every((r) => isTicked(r.id));
        return (
          <Card key={g.id} aria-labelledby={`group-${g.id}`} className="flex flex-col gap-3">
            <div className="flex flex-col">
              <SectionTitle id={`group-${g.id}`} action={<Badge tone="neutral"><span className="tabular">{g.rows.length}</span></Badge>}>{g.title}</SectionTitle>
              <p className="text-sm text-muted">{g.help}</p>
            </div>
            {g.rows.length === 0 ? (
              <p className="text-sm text-muted">None right now.</p>
            ) : (
              <>
                <Button type="button" variant="secondary" onClick={() => toggleGroup(g)}>
                  {allTicked ? "Unselect this group" : "Select all in this group"}
                </Button>
                <ul className="flex flex-col divide-y divide-border">
                  {g.rows.map((r) => (
                    <li key={r.id} className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="flex items-start gap-1">
                        <label className="flex size-11 shrink-0 items-center justify-center">
                          <input type="checkbox" aria-label={`Select ${r.title}`} checked={isTicked(r.id)} onChange={() => toggle(r.id)}
                            className="size-6 accent-accent" />
                        </label>
                        <Link href={`/items/${r.id}`} className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-control p-1 hover:bg-surface-hover">
                          {r.thumb ? (
                            // Plain img: photos come from our own /api/images route, already resized.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={`/api/images/${r.thumb}`} alt={`Photo of ${r.title}`} className="size-16 shrink-0 rounded-thumb bg-surface-2 object-contain shadow-recessed" />
                          ) : (
                            <div aria-hidden="true" className="size-16 shrink-0 rounded-thumb bg-surface-2 shadow-recessed" />
                          )}
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <p className="font-semibold break-words">{r.title}</p>
                            <p className="text-sm text-muted tabular">{r.value}</p>
                            {r.check.length > 0 ? <p className="text-sm font-semibold text-warn break-words">Check this: {r.check.join(", ")}</p> : null}
                            {r.checkWhy && r.checkWhy.length > 0 ? (
                              <ul className="flex flex-col gap-0.5 text-sm text-warn break-words">
                                {r.checkWhy.map((why) => <li key={why}>{why}</li>)}
                              </ul>
                            ) : null}
                            {r.reasons.length > 0 ? (
                              <ul className="flex flex-col gap-0.5 text-sm break-words">
                                {r.reasons.map((why) => <li key={why}>{why}</li>)}
                              </ul>
                            ) : null}
                          </div>
                        </Link>
                      </div>
                      {details[r.id] ? (
                        <details className="rounded-control border border-border bg-surface-2 shadow-recessed">
                          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-accent">More for this card</summary>
                          <div className="flex flex-col gap-3 p-3 pt-0">{details[r.id]}</div>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        );
      })}

      {selected.length > 0 ? (
        <div className={ACTION_BAR_CLASS}>
          {askDelete ? (
            <div className="flex flex-col gap-2">
              <p role="alert" className="text-sm font-semibold">Delete {items(selected.length)}? They go to Recently deleted for 30 days.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="danger" disabled={busy} onClick={() => void run("delete")}>{busy ? "Deleting" : "Yes, delete"}</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setAskDelete(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold" role="status">{items(selected.length)} selected</p>
                <Button type="button" variant="ghost" onClick={() => setTicked([])}>Clear</Button>
              </div>
              {canConfirm ? null : <p className="text-sm text-muted">Confirm works only on cards in Ready to confirm. Untick the others, or open them one by one.</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" disabled={busy || !canConfirm} onClick={() => void run("confirm")}>{busy ? "Confirming" : "Confirm selected"}</Button>
                <Button type="button" variant="danger" disabled={busy} onClick={() => setAskDelete(true)}>Delete selected</Button>
                <Button type="button" variant="danger" className="col-span-2" disabled={busy} onClick={() => setForGood(true)}>Delete for good</Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
      {forGood ? (
        <ForGoodSheet count={selected.length} run={() => deleteForGoodAction({ ids: selected })} onClose={() => setForGood(false)}
          onDone={(removed) => {
            setForGood(false); setTicked([]);
            setMessage(`Deleted ${items(removed)} for good.`);
            router.refresh();
          }} />
      ) : null}
      {selected.length > 0 ? <div aria-hidden="true" className="h-40" /> : null}
    </div>
  );
}
