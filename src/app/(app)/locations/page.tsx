import Link from "next/link";
import { Chevron, IconTile } from "@/components/icons";
import { Badge, DisclosureRow, EmptyState, PageHeader, RowGroup, RowText } from "@/components/ui";
import { formatCents } from "@/lib/money";
import { listLocations } from "@/lib/locations/locations";
import { AddLocationForm, DeleteLocationButton, EditLocationForm } from "./LocationForms";
import { requireOwner } from "@/lib/auth/guard";

export const metadata = { title: "Locations" };

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export default async function LocationsPage() {
  await requireOwner();
  const list = listLocations();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Locations" subtitle="Where your cards physically live, so you can find them again." />

      <DisclosureRow feature="add" title="Add a location" subtitle="A box, binder or shelf" open={list.length === 0}>
        <AddLocationForm />
      </DisclosureRow>

      {list.length === 0 ? (
        <EmptyState
          title="No locations yet"
          body={'A location is a place where you keep cards, like "Box 1" or "Rookies binder". Add one above, then choose it when you scan or edit an item.'}
        />
      ) : (
        <RowGroup title="Your locations">
          {list.map((l) => (
            <div key={l.id} className="rounded-row bg-surface shadow-control">
              <Link href={`/items?location=${l.id}`} className="flex min-h-[3.25rem] items-center gap-3 rounded-t-row px-3.5 py-2 transition-colors hover:bg-surface-hover">
                <IconTile feature="locations" />
                <RowText
                  title={<>{l.name}{l.kind ? <span className="pl-2 align-middle"><Badge>{l.kind}</Badge></span> : null}<span className="sr-only">. View items</span></>}
                  subtitle={[plural(l.itemCount, "item", "items"), plural(l.unitCount, "card and product", "cards and products"), formatCents(l.totalValueCents)].join(" · ")}
                />
                <Chevron />
              </Link>
              {l.notes ? <p className="px-3.5 pb-2 text-xs break-words text-muted">{l.notes}</p> : null}
              <details className="border-t border-border">
                <summary className="min-h-11 rounded-b-row px-3.5 text-[0.8125rem] font-semibold text-accent transition-colors hover:bg-surface-hover">Edit or delete</summary>
                <div className="flex flex-col gap-3 px-3.5 pb-3.5">
                  <EditLocationForm location={{ id: l.id, name: l.name, kind: l.kind, notes: l.notes }} />
                  <DeleteLocationButton id={l.id} name={l.name} />
                </div>
              </details>
            </div>
          ))}
        </RowGroup>
      )}
    </div>
  );
}
