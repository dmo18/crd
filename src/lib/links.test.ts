import { describe, expect, it } from "vitest";
import { buildSearchQuery, buildWideQuery, EBAY_CATEGORY, linkLabel, POPULATION_NOTE, priceLinks } from "./links";

const blank = {
  kind: "card" as const, year: null, brand: null, setName: null, player: null, cardNumber: null, variation: null,
  grader: null, grade: null, certNumber: null, sport: null, productType: null,
};
const DASHES = new RegExp("[\\u2013\\u2014]");

describe("price links", () => {
  it("builds a card search and skips a set that repeats the brand", () => {
    const item = { ...blank, year: 1989, brand: "Upper Deck", setName: "Upper Deck", player: "Ken Griffey Jr.", cardNumber: "1" };
    // Written as sellers title listings: the number without "#".
    expect(buildSearchQuery(item)).toBe("1989 Upper Deck Ken Griffey Jr. 1");
    const { sales } = priceLinks(item);
    // Sites that show prices without signing in come first; eBay asks for a sign in before sold listings.
    expect(sales.map((l) => l.label)).toEqual([
      "SportsCardsPro prices", "SportsCardsPro, wider search", "130point sold prices", "Google search",
      "eBay for sale now", "eBay sold listings (eBay asks you to sign in)", "COMC search", "TCDB card pages",
    ]);
    const scp = new URL(sales[0].href);
    expect(scp.hostname).toBe("www.sportscardspro.com");
    expect(scp.pathname).toBe("/search-products");
    expect(scp.searchParams.get("type")).toBe("prices");
    expect(scp.searchParams.get("q")).toBe("1989 Upper Deck Ken Griffey Jr. 1");
    expect(new URL(sales[1].href).searchParams.get("q")).toBe("1989 Upper Deck Ken Griffey Jr.");
    expect(sales[2]).toEqual({ label: "130point sold prices", href: "https://130point.com/sales/", paste: "words" });
    // The site takes no words in its address: the button says to paste the card name (review 7).
    expect(linkLabel(sales[2]!)).toBe("130point sold prices (paste the card name)");
    expect(new URL(sales[3].href).searchParams.get("q")).toBe("1989 Upper Deck Ken Griffey Jr. 1 sold");
    const forSale = new URL(sales[4].href);
    expect(forSale.hostname).toBe("www.ebay.com");
    expect(forSale.pathname).toBe("/sch/i.html");
    expect(forSale.searchParams.get("_nkw")).toBe("1989 Upper Deck Ken Griffey Jr. 1");
    expect(forSale.searchParams.get("_sacat")).toBe(EBAY_CATEGORY);
    expect(EBAY_CATEGORY).toBe("212");
    expect(forSale.searchParams.has("LH_Sold")).toBe(false);
    const sold = new URL(sales[5].href);
    expect(sold.searchParams.get("LH_Sold")).toBe("1");
    expect(sold.searchParams.get("LH_Complete")).toBe("1");
    expect(linkLabel(sales[5]!)).toBe("eBay sold listings (eBay asks you to sign in)");
    expect(sales[6].href).toBe("https://www.comc.com/Cards,=1989+Upper+Deck+Ken+Griffey+Jr.+1");
    const tcdb = new URL(sales[7].href);
    expect(tcdb.hostname).toBe("www.google.com");
    expect(tcdb.searchParams.get("q")).toBe("site:tcdb.com 1989 Upper Deck Ken Griffey Jr.");
    for (const l of sales) expect(DASHES.test(l.label)).toBe(false);
  });

  it("writes a basketball or hockey year as the season and does not repeat the brand in the set", () => {
    const item = { ...blank, sport: "basketball" as const, year: 1993, brand: "Fleer", setName: "Fleer Ultra", player: "Michael Jordan", cardNumber: "30" };
    expect(buildSearchQuery(item)).toBe("1993-94 Fleer Ultra Michael Jordan 30");
    expect(buildWideQuery(item)).toBe("1993-94 Fleer Michael Jordan");
    expect(buildSearchQuery({ ...item, sport: "hockey" as const, year: 1999 })).toContain("1999-00 ");
    expect(buildSearchQuery({ ...item, sport: "baseball" as const })).toContain("1993 Fleer Ultra");
    // Nothing wider to offer without a player.
    expect(buildWideQuery({ ...item, player: null })).toBe("");
  });

  it("adds rookie, print run, autograph and grade words", () => {
    const item = {
      ...blank, year: 2020, brand: "Topps", setName: "Chrome", player: "Joe Modern", cardNumber: "#12",
      isRookie: true, isAutograph: true, serialNumber: "045/099", grader: "PSA", grade: "9",
    };
    expect(buildSearchQuery(item)).toBe("2020 Topps Chrome Joe Modern 12 RC /99 auto PSA 9");
    expect(buildSearchQuery({ ...item, serialNumber: null, serialEdition: "25" })).toContain("/25");
  });

  it("strips accents and encodes awkward characters instead of letting them change the address", () => {
    const item = { ...blank, year: 1990, brand: "Topps & Co", player: 'José "Joe" O\'Neil?x=1&y=2', cardNumber: "A#1" };
    expect(buildSearchQuery(item)).toBe("1990 Topps & Co Jose Joe O'Neil?x=1&y=2 A#1");
    for (const link of priceLinks(item).sales) {
      const url = new URL(link.href);
      expect(url.searchParams.has("y")).toBe(false);
      expect(url.searchParams.has("x")).toBe(false);
      expect(link.href).not.toContain('"');
      expect(link.href).not.toContain(" ");
      expect(link.href.startsWith("https://")).toBe(true);
    }
    const comc = priceLinks(item).sales.find((l) => l.label === "COMC search")!;
    expect(decodeURIComponent(comc.href.split("Cards,=")[1].replace(/\+/g, " "))).toBe(buildSearchQuery(item));
    expect(new URL(comc.href).hostname).toBe("www.comc.com");
    expect(buildSearchQuery({ ...blank, player: "Zdeno Chára\u0000\n" })).toBe("Zdeno Chara");
  });

  it("gives certificate and population links for graded cards, only with a clean number", () => {
    const graded = { ...blank, year: 1986, brand: "Fleer", player: "Michael Jordan", cardNumber: "57", grader: "psa", grade: "8", certNumber: "12345678" };
    expect(buildSearchQuery(graded)).toContain("psa 8");
    const links = priceLinks(graded);
    expect(links.cert).toEqual([{ label: "PSA certificate", href: "https://www.psacard.com/cert/12345678" }]);
    expect(links.population.map((l) => l.label)).toEqual(["PSA population report"]);
    expect(priceLinks({ ...graded, certNumber: "12/../x" }).cert).toEqual([]);
    expect(priceLinks({ ...graded, grader: "CGC" }).cert[0].href).toBe("https://www.cgccards.com/certlookup/12345678/");
    expect(priceLinks({ ...graded, grader: "SGC" }).cert[0].paste).toBe("cert");
    expect(priceLinks({ ...graded, grader: "Beckett" }).population[0].label).toBe("Beckett population report");
    expect(priceLinks({ ...graded, grader: "Other Co" }).population).toHaveLength(4);
    expect(priceLinks({ ...graded, grader: null }).population).toEqual([]);
    expect(POPULATION_NOTE).toBe("This counts graded copies, not how many were printed");
  });

  it("searches sealed product as sealed, and gives nothing for bulk or blank items", () => {
    const sealed = { ...blank, kind: "sealed" as const, year: 1990, brand: "Topps", sport: "baseball" as const, productType: "box" as const };
    expect(buildSearchQuery(sealed)).toBe("1990 Topps baseball wax box sealed");
    expect(priceLinks(sealed).sales.map((l) => l.label)).toEqual(["130point sold prices", "Google search", "eBay for sale now", "eBay sold listings (eBay asks you to sign in)"]);
    expect(priceLinks({ ...blank, kind: "bulk" as const, year: 1988, brand: "Donruss" }).sales).toEqual([]);
    expect(priceLinks(blank)).toEqual({ query: "", sales: [], cert: [], population: [] });
    expect(buildSearchQuery({ ...blank, player: "x".repeat(300) }).length).toBeLessThanOrEqual(120);
  });
});
