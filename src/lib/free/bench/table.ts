/**
 * The one table of npm run bench:all (scripts/reading-scoreboard.ts): a row
 * per set and split, made from the numbers scripts/reading-bench.ts writes
 * with --out. Pure text, no files. Held back splits have totals only (the
 * bench leaves their text numbers and per photo counts out).
 */
export type SplitStats = {
  cards: number;
  secondsPerCard: number;
  many: { scans: number; made: number; expected: number; missing: number; extra: number };
  photos: { found: number; expected: number };
  fields: { right: number; wrong: number; blank: number };
  sureFields: { right: number; wrong: number; blank: number };
  wrongSure: number;
  filed: number;
  wronglyFiled: number;
  fullySure: number;
  text: { of: number; surname: number; number: number; maker: number } | null;
};

export type TableRow = { set: string; split: string; stats: SplitStats };

const COLUMNS = [
  "set / split", "cards", "items/expected (missing, extra)", "found/in photos", "right/wrong/blank",
  "sure", "wrong sure", "all four sure", "filed", "wrongly filed", "in text: name/number/maker", "s per card",
];

function cells(r: TableRow): string[] {
  const s = r.stats;
  const many = s.many.scans > 0 ? `${s.many.made}/${s.many.expected} (${s.many.missing}, ${s.many.extra})` : "-";
  const photos = s.photos.expected > 0 ? `${s.photos.found}/${s.photos.expected}` : "-";
  const text = s.text ? `${s.text.surname}/${s.text.number}/${s.text.maker} of ${s.text.of}` : "held back";
  return [
    `${r.set} ${r.split}`, String(s.cards), many, photos,
    `${s.fields.right}/${s.fields.wrong}/${s.fields.blank}`, String(s.sureFields.right + s.sureFields.wrong),
    String(s.wrongSure), `${s.fullySure} of ${s.cards}`, String(s.filed), String(s.wronglyFiled), text,
    s.secondsPerCard.toFixed(1),
  ];
}

/** Rows as aligned text, columns joined by two spaces. */
export function formatTable(rows: TableRow[]): string {
  const body = [COLUMNS, ...rows.map(cells)];
  const widths = COLUMNS.map((_, i) => Math.max(...body.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ").trimEnd();
  return [line(body[0]), widths.map((w) => "-".repeat(w)).join("  "), ...body.slice(1).map(line)].join("\n");
}

/** The two safety numbers over all rows: wrong sure fields and wrongly filed cards. */
export function safetyTotals(rows: TableRow[]): { wrongSure: number; wronglyFiled: number } {
  return {
    wrongSure: rows.reduce((n, r) => n + r.stats.wrongSure, 0),
    wronglyFiled: rows.reduce((n, r) => n + r.stats.wronglyFiled, 0),
  };
}
