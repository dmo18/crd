import { CopyText } from "@/components/items/CopyText";
import { GuideRefresh } from "@/components/items/GuideRefresh";
import { QuickValue } from "@/components/items/QuickValue";
import { Card, SectionTitle, buttonClass } from "@/components/ui";
import type { Item } from "@/db/schema";
import { linkLabel, POPULATION_NOTE, priceLinks, type PriceLink } from "@/lib/links";
import { formatCents } from "@/lib/money";
import { guidePrice } from "@/lib/valuation/guide";

const LINK_CLASS = buttonClass("secondary", "h-full w-full px-2 text-[0.8125rem]");

function LinkList({ links }: { links: PriceLink[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {links.map((link) => (
        <li key={link.label}>
          <a href={link.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            {linkLabel(link)}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Find the value" on the item page: the guide price status, "Check real
 * sales" links built only from the item's fields (the server never calls
 * these sites), and a box to save the price the owner saw.
 */
export function PriceLinks({ item }: { item: Item }) {
  const links = priceLinks(item);
  // The guide's missing line does not depend on stored facts, so the pure function is enough here.
  const guide = guidePrice(item);
  const guideBehindOwnValue = item.manualValueCents != null && item.valueSource === "price_guide" && item.estLowCents != null;
  const needsWords = links.sales.some((l) => l.paste === "words") || links.population.some((l) => l.paste === "words");
  const needsCert = links.cert.some((l) => l.paste === "cert") && item.certNumber;

  return (
    <Card className="flex flex-col gap-3">
      <SectionTitle>Find the value</SectionTitle>
      {!guide.ok ? <p className="text-sm">{guide.missing}</p> : null}
      {guideBehindOwnValue ? (
        <p className="text-sm text-muted">
          Price guide (rough): {formatCents(item.estLowCents)} to {formatCents(item.estHighCents)}. Your own value is used.
        </p>
      ) : null}
      {item.manualValueCents == null ? <GuideRefresh itemId={item.id} /> : null}

      {links.sales.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-control bg-surface-2 p-3 shadow-recessed" aria-label="Check real sales">
          <h3 className="text-[0.875rem] font-semibold">Check real sales</h3>
          <p className="text-sm text-muted">Opens other websites. Look for recent sold prices in similar condition.</p>
          <LinkList links={links.sales} />
          {needsWords ? <CopyText text={links.query} label="Copy the card name" /> : null}
        </section>
      ) : null}

      {links.cert.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-control bg-surface-2 p-3 shadow-recessed" aria-label="Certificate">
          <h3 className="text-[0.875rem] font-semibold">Check the certificate</h3>
          <LinkList links={links.cert} />
          {needsCert ? <CopyText text={item.certNumber!.trim()} label="Copy certificate number" /> : null}
        </section>
      ) : null}

      {links.population.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-control bg-surface-2 p-3 shadow-recessed" aria-label="Graded copies">
          <h3 className="text-[0.875rem] font-semibold">How many graded copies</h3>
          <LinkList links={links.population} />
          <p className="text-sm text-muted">{POPULATION_NOTE}.</p>
        </section>
      ) : null}

      {links.sales.length > 0 ? (
        <QuickValue itemId={item.id} label="I checked: it sells for about" />
      ) : (
        <QuickValue itemId={item.id} help="Enter what you think the whole lot is worth." />
      )}
    </Card>
  );
}
