"use client";

import { useState } from "react";
import { Button, Card, INPUT_CLASS, Notice } from "@/components/ui";
import { resetEverythingAction, type ResetDone } from "@/lib/reset/actions";

type Now = { items: number; photos: number; scans: number; valuations: number; undoEntries: number; activity: number; wanted: number; catalogRows: number; locations: number };
const num = (n: number) => n.toLocaleString("en-US");

function Tick({ id, checked, onChange, title, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-accent" />
      <label htmlFor={id} className="flex min-h-11 flex-col gap-0.5">
        <span className="text-[0.9375rem] font-medium">{title}</span>
        <span className="text-[0.78125rem] text-muted">{children}</span>
      </label>
    </div>
  );
}

export function ResetForm({ now }: { now: Now }) {
  const [readerPhotos, setReaderPhotos] = useState(false);
  const [catalog, setCatalog] = useState(false);
  const [locations, setLocations] = useState(false);
  const [backup, setBackup] = useState(true);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ResetDone | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const r = await resetEverythingAction({ phrase, readerPhotos, catalog, locations, backup });
      if ("error" in r) setError(r.error);
      else setDone(r);
    } catch {
      setError("Could not reach the server. Nothing was changed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const c = done.counts;
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="text-[0.9375rem] font-semibold">Everything was reset</h2>
        <ul className="list-disc pl-6 text-sm" role="status">
          <li>{num(c.items)} {c.items === 1 ? "card" : "cards"} erased</li>
          <li>{num(c.photos)} {c.photos === 1 ? "photo record" : "photo records"} and {num(c.filesRemoved)} {c.filesRemoved === 1 ? "photo file" : "photo files"} removed</li>
          <li>{num(c.scans)} {c.scans === 1 ? "scan" : "scans"} erased</li>
          <li>{num(c.valuations + c.snapshots)} {c.valuations + c.snapshots === 1 ? "value record" : "value records"} erased</li>
          <li>{num(c.undoEntries)} {c.undoEntries === 1 ? "undo entry" : "undo entries"} and {num(c.activity)} {c.activity === 1 ? "activity entry" : "activity entries"} erased</li>
          <li>{num(c.wanted)} wanted {c.wanted === 1 ? "card" : "cards"} erased</li>
          {done.options.readerPhotos ? <li>{num(c.readerFiles)} reader check photos removed</li> : null}
          {done.options.catalog ? <li>{num(c.catalogRows)} stored catalog answers erased</li> : null}
          {done.options.locations ? <li>{num(c.locations)} {c.locations === 1 ? "location" : "locations"} erased</li> : null}
          {done.backupFile ? <li>Safety copy saved as {done.backupFile}. It holds the old card records and their photos. {c.oldBackupsRemoved > 0 ? `${num(c.oldBackupsRemoved)} older ${c.oldBackupsRemoved === 1 ? "copy" : "copies"} removed.` : ""}</li> : null}
        </ul>
        {done.warning ? <Notice tone="warn">{done.warning}</Notice> : null}
        <Notice tone="accent">Your password and settings were not changed.</Notice>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-2">
        <h2 className="text-[0.9375rem] font-semibold">Always erased</h2>
        <ul className="list-disc pl-6 text-sm">
          <li>Every card: {num(now.items)} now, with all their photos ({num(now.photos)})</li>
          <li>Every scan and its photos ({num(now.scans)} scans)</li>
          <li>Values and value history ({num(now.valuations)} records)</li>
          <li>The undo list ({num(now.undoEntries)})</li>
          <li>The activity log ({num(now.activity)}), except sign-ins and password changes, which stay</li>
          <li>The want list ({num(now.wanted)}) and Recently deleted</li>
        </ul>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-[0.9375rem] font-semibold">Also erase</h2>
        <Tick id="reset-reader" checked={readerPhotos} onChange={setReaderPhotos} title="Photos kept for checking the reader">
          Copies of scans kept so the card reading can be checked.
        </Tick>
        <Tick id="reset-catalog" checked={catalog} onChange={setCatalog} title="What the free card catalog told us (stored answers, set lists, player facts)">
          Asking again uses your free daily limit. ({num(now.catalogRows)} stored now.)
        </Tick>
        <Tick id="reset-locations" checked={locations} onChange={setLocations} title="Storage locations">
          Your boxes, binders and shelves. Leave this unticked to keep them. ({num(now.locations)} now.)
        </Tick>
      </Card>

      <Card className="flex flex-col gap-2">
        <Tick id="reset-backup" checked={backup} onChange={setBackup} title="Keep a safety copy of the database for 30 days (recommended)">
          The copy is made first. It holds the card records and their photos. Copies older than 30 days are removed the next time you reset.
        </Tick>
      </Card>

      <Notice tone="accent">Never changed: your password and sign-in settings, the count of free daily calls, connection keys, alerts, and the built-in player table and price guide.</Notice>

      <Card className="flex flex-col gap-3 border-danger/40">
        <h2 className="text-[0.9375rem] font-semibold text-danger">This can not be undone</h2>
        <label htmlFor="reset-word" className="text-[0.8125rem] font-semibold">Type the word RESET to go on</label>
        <input id="reset-word" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} className={INPUT_CLASS} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="button" variant="danger" disabled={busy || phrase.trim() === ""} onClick={() => void go()}>
          {busy ? "Erasing" : "Erase my cards and what I ticked"}
        </Button>
      </Card>
    </div>
  );
}
