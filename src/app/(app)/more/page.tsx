import { Alerts } from "@/components/more/Alerts";
import { ChangePassword } from "@/components/more/ChangePassword";
import { ConnectionCheck } from "@/components/more/ConnectionCheck";
import { SignOutOthers } from "@/components/more/SignOutOthers";
import { SignOutButton } from "@/components/nav/SignOutButton";
import { Card, NavList, NavRow, Notice, PageHeader } from "@/components/ui";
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
    <div className="flex flex-col gap-4">
      <PageHeader title="More" />

      <NavList title="Collection">
        <NavRow href="/locations" title="Locations" body="Boxes, binders and shelves where your cards are kept." icon={<><path d="M3 9l9-5 9 5v10a1 1 0 01-1 1H4a1 1 0 01-1-1z" /><path d="M9 20v-6h6v6" /></>} />
        <NavRow href="/sets" title="Sets" body="See what is missing from each set and mark the cards you want." tone="gold" icon={<><rect x="3" y="4" width="7" height="7" rx="1.5" /><rect x="14" y="4" width="7" height="7" rx="1.5" /><rect x="3" y="15" width="7" height="5" rx="1.5" /><rect x="14" y="15" width="7" height="5" rx="1.5" /></>} />
        <NavRow href="/search" title="Search cards" body="Find a card in the catalog by words." icon={<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>} />
        <NavRow href="/items/new" title="Add by hand" body="Type a card in yourself." tone="good" icon={<path d="M12 5v14M5 12h14" />} />
      </NavList>

      <NavList title="Manage records">
        <NavRow href="/manage" title="Select and edit" body="Pick many cards and fix, move, check or delete them in one go." icon={<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>} />
        <NavRow href="/manage/deleted" title="Recently deleted" body="Bring back items deleted in the last 30 days." tone="neutral" icon={<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>} />
        <NavRow href="/scans" title="Scan activity" body="What was read, what is waiting and what did not work." icon={<><path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3" /><circle cx="12" cy="12" r="3" /></>} />
      </NavList>

      <NavList title="Export and import">
        <NavRow href="/api/export" download title="Download spreadsheet (CSV)" body="Opens in Excel, Numbers or Google Sheets. Good for insurance records." tone="good" icon={<><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>} />
        <NavRow href="/more/import" title="Import from a spreadsheet" body="Bring in cards from a CSV file, or bring back an edited export to update the same items." icon={<><path d="M12 15V4M7 9l5-5 5 5" /><path d="M5 20h14" /></>} />
        <NavRow href="/more/connections" title="Connections" body="Outside sources the app uses for card facts. Test them, switch them off, and see how many calls were made." tone="neutral" icon={<><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></>} />
      </NavList>

      <Card className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">Card reading</h2>
        <Notice tone={mode === "sample" ? "warn" : "accent"}>
          {mode === "free"
            ? "Cards are read on this server with free text recognition, and players are checked on Wikidata, a free public database. No keys or accounts needed. Blurry or glossy photos may need a quick fix in Review."
            : mode === "sample"
              ? "Sample mode: scans return made-up example cards."
              : "A different reading mode is switched on in the server settings."}
        </Notice>
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">Photo storage</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Photos</dt>
          <dd className="text-right font-semibold">{storage.photos.toLocaleString("en-US")}</dd>
          <dt className="text-muted">Space used</dt>
          <dd className="text-right font-semibold">{formatBytes(storage.totalBytes)}</dd>
          <dt className="text-muted">Average per card</dt>
          <dd className="text-right font-semibold">{storage.perItemBytes == null ? "No cards yet" : formatBytes(storage.perItemBytes)}</dd>
          <dt className="text-muted">Waiting to be made smaller</dt>
          <dd className="text-right font-semibold">{storage.waiting.toLocaleString("en-US")}</dd>
        </dl>
        <p className="text-sm text-muted">
          Photos are kept in a small, sharp format. New photos are made smaller right after they are read, and
          older photos a few at a time in the background. Photos of a failed scan stay full size for 7 days, so you can try again.
        </p>
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">About values</h2>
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

      <NavList title="Safety">
        <NavRow href="/more/activity" title="Activity" body="Sign-ins, wrong passwords and deletions from the last year." icon={<><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /></>} />
        <NavRow href="/more/reset" title="Reset the app" body="Erase your cards and test scans so the app has no memory of them. Your password stays." tone="danger" icon={<><path d="M4 12a8 8 0 1 0 2.5-5.8" /><path d="M4 4v4h4" /></>} />
      </NavList>

      <Alerts channels={channels} />

      <ChangePassword />

      <SignOutOthers />

      <ConnectionCheck />

      <SignOutButton />
    </div>
  );
}
