import Link from "next/link";
import { EmptyState, LinkButton, NavRow, PageHeader, RowGroup } from "@/components/ui";
import { requireOwner } from "@/lib/auth/guard";
import { SPORT_LABELS } from "@/lib/items/labels";
import { cardsWithoutSet, listOwnedSets, ownedLine } from "@/lib/sets/view";

export const metadata = { title: "Sets" };
export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Every set the owner has cards from, built from the owner's own cards (no outside call). */
export default async function SetsPage() {
  await requireOwner();
  const sets = listOwnedSets();
  const noYear = cardsWithoutSet();
  if (sets.length === 0) {
    return (
      <>
        <PageHeader title="Sets" />
        <EmptyState
          title="No sets yet"
          body="A card shows up in a set once it has a year and a brand. Scan a card or add one by hand."
          action={<LinkButton href="/scan">Scan a card</LinkButton>}
        />
      </>
    );
  }
  const sports = [...new Set(sets.map((s) => s.sport))];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Sets" subtitle={`${plural(sets.length, "set", "sets")} you have cards from. Open one to see what is missing.`} />
      {sports.map((sport) => (
        <RowGroup key={sport ?? "none"} title={sport ? SPORT_LABELS[sport] : "Sport not known"}>
          {sets.filter((s) => s.sport === sport).map((s) => (
            <NavRow key={s.key} href={`/sets/${s.key}`} title={s.title} subtitle={ownedLine(s.owned, s.inReview)}
              detail={s.percent != null ? `${s.percent}%` : s.hasChecklist ? <span className="text-xs font-medium text-muted">List kept</span> : undefined} />
          ))}
        </RowGroup>
      ))}
      {noYear > 0 ? (
        <p className="px-1 text-[0.8125rem] text-muted">
          {plural(noYear, "card has", "cards have")} no year or brand, so {noYear === 1 ? "it is" : "they are"} not in a set.{" "}
          <Link href="/items?kind=card" className="inline-flex min-h-11 items-center font-semibold text-accent">See your cards</Link>
        </p>
      ) : null}
    </div>
  );
}
