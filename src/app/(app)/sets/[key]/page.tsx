import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/activity/LocalTime";
import { CopyMissing } from "@/components/sets/CopyMissing";
import { GetChecklist } from "@/components/sets/GetChecklist";
import { BackLink, Badge, Button, buttonClass, Card, CHIP_CLASS, Notice, PageHeader, ROW_CLASS, SectionTitle } from "@/components/ui";
import { requireOwner } from "@/lib/auth/guard";
import { toggleWantAction } from "@/lib/sets/actions";
import { SET_KEY_RE } from "@/lib/sets/identity";
import { asFailure, MAY_BE_INCOMPLETE, NOT_IN_CATALOG, stoppedLine } from "@/lib/sets/messages";
import { missingText } from "@/lib/sets/missing";
import { CHECKLIST_KEEP_DAYS, copiesLine, ownedLine, setView, type SetRow } from "@/lib/sets/view";

export const metadata = { title: "Set" };
export const dynamic = "force-dynamic";

const SHOWS = ["all", "owned", "missing", "wanted"] as const;
type Show = (typeof SHOWS)[number];
const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function Row({ r, setKey, hasList }: { r: SetRow; setKey: string; hasList: boolean }) {
  const num = r.cardNumber ? `#${r.cardNumber}` : "#?";
  if (r.owned) {
    const first = r.items[0];
    const review = r.items.some((i) => i.inReview);
    const copies = copiesLine(r.items.reduce((n, i) => n + i.quantity, 0));
    return (
      <li>
        <Link href={`/items/${first.id}`} className={`${ROW_CLASS} justify-between`}>
          <span className="min-w-0">
            <span className="block text-[0.96875rem] font-medium break-words">{num} {r.player ?? ""}</span>
            {r.listSays ? <span className="block text-xs text-warn">The list says {r.listSays}. Check the name.</span> : null}
            {hasList && !r.onList ? <span className="block text-xs text-muted">Not on the catalog&apos;s list</span> : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <Badge tone="success">Owned</Badge>
            {copies ? <span className="tabular text-xs text-muted">{copies}</span> : null}
            {review ? <Badge tone="warn">In Review</Badge> : null}
          </span>
        </Link>
      </li>
    );
  }
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 rounded-row bg-surface-2 py-1.5 pr-1.5 pl-3.5 shadow-recessed">
      <span className="min-w-0">
        <span className="block text-[0.96875rem] font-medium break-words">{num} {r.player ?? ""}</span>
        {/* The button says Wanted; the line only says what the card is (review 7: not "Wanted Wanted"). */}
        <span className="block text-xs text-muted">Missing{r.team ? `, ${r.team}` : ""}</span>
      </span>
      {r.numberKey ? (
        <form action={toggleWantAction} className="shrink-0">
          <input type="hidden" name="key" value={setKey} />
          <input type="hidden" name="number" value={r.numberKey} />
          <input type="hidden" name="want" value={r.wanted ? "no" : "yes"} />
          <Button
            type="submit" variant="secondary" aria-pressed={r.wanted}
            aria-label={r.wanted ? `Stop wanting ${num} ${r.player ?? ""}` : `Want ${num} ${r.player ?? ""}`}
            className="min-w-24"
          >
            {r.wanted ? "Wanted" : "Want"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export default async function SetPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwner();
  const { key } = await params;
  if (!SET_KEY_RE.test(key) || key.length > 170) notFound();
  const sp = await searchParams;
  const asked = Array.isArray(sp.show) ? sp.show[0] : sp.show;
  const show: Show = (SHOWS as readonly string[]).includes(asked ?? "") ? (asked as Show) : "all";
  const view = setView(key);
  if (!view) notFound();

  const { set, checklist, counts } = view;
  const present = checklist?.present ?? false;
  const stopped = asFailure(set?.lastStop);
  // The last try stopped after the stored list (or with no list yet): say so.
  const showStop = stopped && set?.lastTryAt && (!set.checklistAt || set.lastTryAt.getTime() > set.checklistAt.getTime());
  const notInCatalog = !present && set?.notInCatalogAt != null && !showStop;
  const rows = view.rows.filter((r) => (show === "owned" ? r.owned : show === "missing" ? !r.owned && r.onList : show === "wanted" ? r.wanted : true));
  const missingCount = view.rows.filter((r) => !r.owned).length;
  const tabs: { show: Show; label: string; n: number | null }[] = [
    { show: "all", label: "All", n: null },
    { show: "owned", label: "Owned", n: counts.owned },
    ...(present ? [{ show: "missing" as Show, label: "Missing", n: counts.missing }] : []),
    { show: "wanted", label: "Wanted", n: counts.wanted },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <BackLink href="/sets">All sets</BackLink>
        <PageHeader
          title={view.label}
          subtitle={ownedLine(counts.owned, counts.inReview)}
        />
      </div>

      <Card className="flex flex-col gap-3">
        <SectionTitle>Checklist</SectionTitle>
        {present && checklist ? (
          <>
            {view.percent != null ? (
              <div className="flex flex-col gap-1">
                <p className="tabular text-[1.875rem] leading-tight font-bold tracking-[-0.02em]">{view.percent}% complete</p>
                <div
                  role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent} aria-label="Percent complete"
                  className="h-2 w-full overflow-hidden rounded-full bg-surface-2 shadow-recessed"
                >
                  <div className="h-full rounded-full bg-accent" style={{ width: `${view.percent}%` }} />
                </div>
                <p className="text-[0.8125rem]">You have {counts.ownedOnList.toLocaleString("en-US")} of the {checklist.listed.toLocaleString("en-US")} cards.</p>
              </div>
            ) : (
              <>
                <Notice tone="warn">
                  {MAY_BE_INCOMPLETE}.{" "}
                  {checklist.total != null && checklist.total > checklist.listed
                    ? `The free catalog sent ${checklist.listed.toLocaleString("en-US")} of the set's ${checklist.total.toLocaleString("en-US")} cards, so no percent is shown.`
                    : "Some card numbers are not on it, so no percent is shown."}
                </Notice>
                <p className="text-[0.8125rem]">
                  You have {counts.ownedOnList.toLocaleString("en-US")} of the {checklist.listed.toLocaleString("en-US")} cards on this list.
                </p>
              </>
            )}
            <p className="text-[0.8125rem] text-muted">From the free card catalog, fetched on {day(checklist.at)}. Kept on this server for {CHECKLIST_KEEP_DAYS} days.</p>
          </>
        ) : checklist?.expired ? (
          <p className="text-[0.8125rem]">The checklist fetched on {day(checklist.at)} was cleared after {CHECKLIST_KEEP_DAYS} days. Get it again to see what is missing.</p>
        ) : notInCatalog ? (
          <Notice tone="neutral">{NOT_IN_CATALOG}</Notice>
        ) : (
          <p className="text-[0.8125rem]">
            See which cards of this set you are missing. The app asks the free card catalog for this one set and keeps the list on this server, so this page works afterwards without asking again.
          </p>
        )}
        {showStop && stopped ? (
          <Notice tone="warn">
            {stoppedLine(stopped)} {set?.lastTryAt ? <>Last try: <LocalTime ms={set.lastTryAt.getTime()} />.</> : null}
          </Notice>
        ) : null}
        <GetChecklist setKey={key} again={present || Boolean(checklist?.expired) || notInCatalog} />
      </Card>

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.show} href={t.show === "all" ? `/sets/${key}` : `/sets/${key}?show=${t.show}`}
            aria-current={show === t.show ? "page" : undefined}
            className={CHIP_CLASS}
          >
            {t.label}{t.n != null ? ` ${t.n.toLocaleString("en-US")}` : ""}
          </Link>
        ))}
      </nav>

      {missingCount > 0 ? (
        <div className="flex flex-col gap-2">
          <CopyMissing text={missingText(view)} count={missingCount} />
          <a
            href={`/api/sets/${key}/missing`} download
            className={buttonClass("secondary")}
          >
            Download missing and wanted (CSV)
          </a>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => <Row key={r.numberKey ?? `${r.cardNumber}-${r.player}`} r={r} setKey={key} hasList={present} />)}
        </ul>
      ) : (
        <p className="text-[0.8125rem] text-muted">
          {show === "wanted" ? (present ? "No wanted cards yet. Tap Want on a missing card." : "No wanted cards. Get the checklist to mark the cards you want.") : show === "missing" ? "Nothing missing on this list." : "No cards with a number in this set."}
        </p>
      )}

      {view.noNumber.length > 0 && (show === "all" || show === "owned") ? (
        <Card className="flex flex-col gap-2">
          <SectionTitle>Owned, number not known</SectionTitle>
          <p className="text-[0.8125rem] text-muted">Add the card number on the card&apos;s page to place it on the list.</p>
          <ul className="flex flex-col gap-2">
            {view.noNumber.map((c) => (
              <li key={c.id}>
                <Link href={`/items/${c.id}`} className={`${ROW_CLASS} justify-between`}>
                  <span className="min-w-0 font-semibold break-words">{c.player ?? c.title}</span>
                  {c.inReview ? <Badge tone="warn">In Review</Badge> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
