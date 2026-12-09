"use client";

import { useRef, type ReactNode } from "react";
import { Button, LinkButton, SHEET_CLASS, SHEET_FOOT_CLASS, SHEET_HEAD_CLASS } from "@/components/ui";

/**
 * The "Filters" button and the sheet it opens. The fields are passed in and
 * stay inside the page's search form, so "Show results" sends them all in the
 * link. Closing the sheet without pressing it changes nothing.
 */
export function FilterSheet({ count, clearHref, children }: { count: number; clearHref: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button type="button" variant="secondary" className="w-full" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
        {count > 0 ? `Filters (${count} on)` : "Filters"}
      </Button>
      <dialog
        ref={ref}
        aria-labelledby="filter-sheet-title"
        className={`${SHEET_CLASS} open:flex`}
      >
        <div className={SHEET_HEAD_CLASS}>
          <h2 id="filter-sheet-title" className="text-lg font-semibold tracking-tight">Filters{count > 0 ? ` (${count} on)` : ""}</h2>
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>Close</Button>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto px-4 py-4">{children}</div>
        <div className={SHEET_FOOT_CLASS}>
          <Button type="submit">Show results</Button>
          <LinkButton href={clearHref} variant="secondary">Clear all</LinkButton>
        </div>
      </dialog>
    </>
  );
}
