import { Alerts } from "@/components/more/Alerts";
import { ChangePassword } from "@/components/more/ChangePassword";
import { ConnectionCheck } from "@/components/more/ConnectionCheck";
import { SignOutOthers } from "@/components/more/SignOutOthers";
import { SignOutButton } from "@/components/nav/SignOutButton";
import { DisclosureRow, NavRow, Notice, PageHeader, RowGroup } from "@/components/ui";
import { alertChannels, recognitionMode } from "@/lib/env";
import { formatBytes, storageSummary } from "@/lib/images/archive";
import { requireOwner } from "@/lib/auth/guard";

export const metadata = { title: "More" };

export default async function MorePage() {
  await requireOwner();
  const mode = recognitionMode();
  const channels = alertChannels().map((c) => (c === "telegram" ? "Telegram" : "Discord"));
  const storage = storageSummary();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="More" />

      <RowGroup title="Collection">
        <NavRow href="/locations" feature="locations" title="Locations" subtitle="Boxes, binders and shelves" label="Manage locations" />
        <NavRow href="/sets" feature="sets" title="Sets" subtitle="Checklists and missing cards" label="See your sets" />
        <NavRow href="/search" feature="search" title="Add a card" subtitle="Search the catalog or type it in" label="Search cards" />
        <NavRow href="/items/new" feature="add" title="Add by hand" subtitle="Fill in a card yourself" label="Add by hand" />
        <NavRow href="/manage" feature="manage" title="Manage records" subtitle="Fix, move or delete many at once" label="Select and edit" />
        <NavRow href="/manage/deleted" feature="deleted" title="Recently deleted" subtitle="Kept for 30 days" label="Recently deleted" />
        <NavRow href="/scans" feature="scans" title="Scan activity" subtitle="Read, waiting and failed scans" label="See scan activity" />
      </RowGroup>

      <RowGroup title="Export and import">
        <NavRow href="/api/export" download feature="export" title="Download spreadsheet (CSV)" subtitle="For Excel, Numbers or insurance" />
        <NavRow href="/more/import" feature="import" title="Import from a spreadsheet" subtitle="Add cards or bring back an export" label="Import from a spreadsheet" />
      </RowGroup>

      <RowGroup title="Reading and sources">
        <NavRow href="/more/connections" feature="connections" title="Connections" subtitle="Outside sources, tests and call counts" label="See connections" />
        <DisclosureRow feature="reading" title="Card reading" subtitle={mode === "sample" ? "Sample mode" : mode === "free" ? "Free, on this server" : "Other mode"}>
          <Notice tone={mode === "sample" ? "warn" : "neutral"}>
            {mode === "free"
              ? "Cards are read on this server with free text recognition, and players are checked on Wikidata, a free public database. No keys or accounts needed. Blurry or glossy photos may need a quick fix in Review."
              : mode === "sample"
                ? "Sample mode: scans return made-up example cards."
                : "A different reading mode is switched on in the server settings."}
          </Notice>
        </DisclosureRow>
        <DisclosureRow feature="photos" title="Photo storage" subtitle={`${storage.photos.toLocaleString("en-US")} photos, ${formatBytes(storage.totalBytes)}`}>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-control bg-surface-2 px-3 py-2.5 text-[0.8125rem] shadow-recessed">
            <dt className="text-muted">Photos</dt>
            <dd className="tabular text-right font-semibold">{storage.photos.toLocaleString("en-US")}</dd>
            <dt className="text-muted">Space used</dt>
            <dd className="tabular text-right font-semibold">{formatBytes(storage.totalBytes)}</dd>
            <dt className="text-muted">Average per card</dt>
            <dd className="tabular text-right font-semibold">{storage.perItemBytes == null ? "No cards yet" : formatBytes(storage.perItemBytes)}</dd>
            <dt className="text-muted">Waiting to be made smaller</dt>
            <dd className="tabular text-right font-semibold">{storage.waiting.toLocaleString("en-US")}</dd>
          </dl>
          <p className="text-[0.8125rem] text-muted">
            Photos are kept in a small, sharp format. New photos are made smaller right after they are read, and
            older photos a few at a time in the background. Photos of a failed scan stay full size for 7 days, so you can try again.
          </p>
        </DisclosureRow>
        <DisclosureRow feature="values" title="About values" subtitle="How rough values are worked out">
          <p className="text-[0.8125rem] text-muted">
            Every card with a year and a player or card number gets a rough value from the app&apos;s built-in price guide.
            It looks at the year, the maker, the player and known key cards. It is a rough range, not an appraisal.
          </p>
          <p className="text-[0.8125rem] text-muted">If you enter your own value for an item, your value always wins.</p>
          <p className="text-[0.8125rem] text-muted">
            On each card, the Check real sales buttons open recent sold listings for that card, so you can see what it really sells for before you sell or insure it.
          </p>
        </DisclosureRow>
      </RowGroup>

      <RowGroup title="Account">
        <NavRow href="/more/activity" feature="activity" title="Activity" subtitle="Sign-ins and deletions, last year" label="See activity" />
        <DisclosureRow feature="password" title="Password" subtitle="Change your password">
          <ChangePassword />
        </DisclosureRow>
        <DisclosureRow feature="devices" title="Other devices" subtitle="Sign out every other device">
          <SignOutOthers />
        </DisclosureRow>
        <DisclosureRow feature="alerts" title="Alerts" subtitle={channels.length > 0 ? `On, to ${channels.join(" and ")}` : "Off"}>
          <Alerts channels={channels} />
        </DisclosureRow>
        <DisclosureRow feature="check" title="Connection check" subtitle="The address the server sees">
          <ConnectionCheck />
        </DisclosureRow>
        <SignOutButton />
      </RowGroup>

      <RowGroup title="Start over">
        <NavRow href="/more/reset" feature="reset" title="Reset the app" subtitle="Erase cards and scans, keep password" />
      </RowGroup>
    </div>
  );
}
