import { Alerts } from "@/components/more/Alerts";
import { ChangePassword } from "@/components/more/ChangePassword";
import { ConnectionCheck } from "@/components/more/ConnectionCheck";
import { SignOutOthers } from "@/components/more/SignOutOthers";
import { SignOutButton } from "@/components/nav/SignOutButton";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, LinkButton, Notice, PageHeader, ROW_CLASS, SectionTitle, cx } from "@/components/ui";
import { alertChannels, recognitionMode } from "@/lib/env";
import { formatBytes, storageSummary } from "@/lib/images/archive";
import { requireOwner } from "@/lib/auth/guard";

export const metadata = { title: "More" };

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
  );
}
const ICONS = {
  box: <Svg><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="m3 7.5 9 4.5 9-4.5M12 12v9" /></Svg>,
  layers: <Svg><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></Svg>,
  search: <Svg><circle cx="11" cy="11" r="6" /><path d="m20 20-4-4" /></Svg>,
  plus: <Svg><path d="M12 5v14M5 12h14" /></Svg>,
  check: <Svg><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></Svg>,
  trash: <Svg><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>,
  scan: <Svg><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" /></Svg>,
  download: <Svg><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></Svg>,
  upload: <Svg><path d="M12 16V5m0 0-4 4m4-4 4 4M5 20h14" /></Svg>,
  plug: <Svg><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5" /></Svg>,
  clock: <Svg><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></Svg>,
};

function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted"><path d="m9 6 6 6-6 6" /></svg>
  );
}

function RowIcon({ children }: { children: ReactNode }) {
  return <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">{children}</span>;
}

/** A settings group: a titled raised card holding rows. */
function Group({ title, danger, children }: { title: string; danger?: boolean; children: ReactNode }) {
  return (
    <Card className={cx("flex flex-col gap-2", danger && "border-danger/40")}>
      <SectionTitle>{title}</SectionTitle>
      {children}
    </Card>
  );
}

/** One row that opens a page. The link text is the old button wording, kept for screen readers and tests. */
function SettingsLink({ href, icon, title, text, label }: { href: string; icon: ReactNode; title: string; text?: string; label: string }) {
  return (
    <Link href={href} className={ROW_CLASS} aria-label={text ? `${title}: ${label}` : label}>
      <RowIcon>{icon}</RowIcon>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {text ? <span className="block text-sm text-muted">{text}</span> : null}
      </span>
      <Chevron />
    </Link>
  );
}

export default async function MorePage() {
  await requireOwner();
  const mode = recognitionMode();
  const channels = alertChannels().map((c) => (c === "telegram" ? "Telegram" : "Discord"));
  const storage = storageSummary();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="More" />

      <Group title="Collection">
        <SettingsLink href="/locations" icon={ICONS.box} title="Locations" text="Boxes, binders and shelves where your cards are kept." label="Manage locations" />
        <SettingsLink href="/sets" icon={ICONS.layers} title="Sets" text="Every set you have cards from. Get a set's checklist to see what is missing and mark the cards you want." label="See your sets" />
        <SettingsLink href="/search" icon={ICONS.search} title="Add a card" text="Search the card catalog by words, or type a card in yourself." label="Search cards" />
        <SettingsLink href="/items/new" icon={ICONS.plus} title="Add by hand" label="Add by hand" />
        <SettingsLink href="/manage" icon={ICONS.check} title="Manage records" text="Pick many cards and fix, move, check or delete them in one go." label="Select and edit" />
        <SettingsLink href="/manage/deleted" icon={ICONS.trash} title="Recently deleted" label="Recently deleted" />
        <SettingsLink href="/scans" icon={ICONS.scan} title="Scan activity" text="What was read, what is waiting and what did not work." label="See scan activity" />
      </Group>

      <Group title="Export and import">
        <a href="/api/export" download className={ROW_CLASS}>
          <RowIcon>{ICONS.download}</RowIcon>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Download spreadsheet (CSV)</span>
            <span className="block text-sm text-muted">Opens in Excel, Numbers or Google Sheets. Good for insurance records.</span>
          </span>
          <Chevron />
        </a>
        <SettingsLink href="/more/import" icon={ICONS.upload} title="Import from a spreadsheet" text="Bring in cards from a CSV file, or bring back an edited export to update the same items." label="Import from a spreadsheet" />
      </Group>

      <Group title="Reading and sources">
        <SettingsLink href="/more/connections" icon={ICONS.plug} title="Connections" text="Outside sources the app uses for card facts. Test them, switch them off, and see how many calls were made." label="See connections" />
        <Card level="recessed" className="flex flex-col gap-2 p-3">
          <h3 className="text-sm font-semibold">Card reading</h3>
          <Notice tone={mode === "sample" ? "warn" : "accent"}>
            {mode === "free"
              ? "Cards are read on this server with free text recognition, and players are checked on Wikidata, a free public database. No keys or accounts needed. Blurry or glossy photos may need a quick fix in Review."
              : mode === "sample"
                ? "Sample mode: scans return made-up example cards."
                : "A different reading mode is switched on in the server settings."}
          </Notice>
        </Card>
        <Card level="recessed" className="flex flex-col gap-2 p-3">
          <h3 className="text-sm font-semibold">Photo storage</h3>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Photos</dt>
            <dd className="tabular text-right font-semibold">{storage.photos.toLocaleString("en-US")}</dd>
            <dt className="text-muted">Space used</dt>
            <dd className="tabular text-right font-semibold">{formatBytes(storage.totalBytes)}</dd>
            <dt className="text-muted">Average per card</dt>
            <dd className="tabular text-right font-semibold">{storage.perItemBytes == null ? "No cards yet" : formatBytes(storage.perItemBytes)}</dd>
            <dt className="text-muted">Waiting to be made smaller</dt>
            <dd className="tabular text-right font-semibold">{storage.waiting.toLocaleString("en-US")}</dd>
          </dl>
          <p className="text-sm text-muted">
            Photos are kept in a small, sharp format. New photos are made smaller right after they are read, and
            older photos a few at a time in the background. Photos of a failed scan stay full size for 7 days, so you can try again.
          </p>
        </Card>
        <Card level="recessed" className="flex flex-col gap-2 p-3">
          <h3 className="text-sm font-semibold">About values</h3>
          <p className="text-sm text-muted">
            Every card with a year and a player or card number gets a rough value from the app&apos;s built-in price guide.
            It looks at the year, the maker, the player and known key cards. It is a rough range, not an appraisal.
          </p>
          <p className="text-sm text-muted">
            If you enter your own value for an item, your value always wins.
          </p>
          <p className="text-sm text-muted">
            On each card, the Check real sales buttons open recent sold listings for that card, so you can see what it really sells for before you sell or insure it.
          </p>
        </Card>
      </Group>

      <Group title="Account">
        <SettingsLink href="/more/activity" icon={ICONS.clock} title="Activity" text="Sign-ins, wrong passwords and deletions from the last year." label="See activity" />
      </Group>

      <Alerts channels={channels} />

      <ChangePassword />

      <SignOutOthers />

      <ConnectionCheck />

      <SignOutButton />

      <Group title="Start over" danger>
        <p className="px-1 text-sm text-muted">Erase your cards and test scans so the app has no memory of them. Your password stays.</p>
        <LinkButton href="/more/reset" variant="danger">Reset the app</LinkButton>
      </Group>
    </div>
  );
}
