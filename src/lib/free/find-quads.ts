import { z } from "zod";

/**
 * The new card finder's choosing half (plan D5, task 5 of the reading
 * rebuild). The pixel work is done by the reader worker (ocr/worker.py, job
 * "find"): it returns outlines seen in several masks, each as its smallest
 * turned rectangle, and a coarse grid of fine detail. This file picks the
 * cards from those candidates by physical facts only, so the normal tests
 * can replay recorded candidates without the reader:
 * - a card is a rectangle of 2.5 by 3.5 inches;
 * - its outline fills that rectangle;
 * - all cards in one photo are about the same size, and a find twice that
 *   size is two cards lying side by side;
 * - cards do not overlap;
 * - a card with no visible border still shows print: a patch of detail of
 *   a card's size that no found card explains is a "weak" find.
 * No model, no tuning to one photo.
 */

export const FinderCandidateSchema = z.object({
  mask: z.string().max(32),
  corners: z.array(z.tuple([z.number().finite(), z.number().finite()])).length(4),
  quad: z.array(z.tuple([z.number().finite(), z.number().finite()])).length(4).nullable(),
  area: z.number().min(0).max(4),
  fill: z.number().min(0).max(1),
  ratio: z.number().min(0).max(1),
  edge: z.boolean(),
  /** Share of the outline lying on the photo's border. */
  edgeRun: z.number().min(0).max(1),
});

export const FinderRawSchema = z.object({
  width: z.number().int().positive().max(10_000),
  height: z.number().int().positive().max(10_000),
  finds: z.array(FinderCandidateSchema).max(300),
  grid: z.object({
    cols: z.number().int().positive().max(128),
    rows: z.number().int().positive().max(128),
    cells: z.array(z.number().int().min(0).max(255)).max(128 * 128),
  }),
});

export type FinderCandidate = z.infer<typeof FinderCandidateSchema>;
export type FinderRaw = z.infer<typeof FinderRawSchema>;
type Pt = [number, number];

/** One card found: four corners as photo fractions, top left, top right, bottom right, bottom left. */
export type CardFind = {
  corners: Pt[];
  /** Share of the photo the card covers. */
  area: number;
  /** "mask" a card outline was seen; "split" half of a double find; "edge" cut by the photo's edge; "weak" print patch only. */
  how: "mask" | "split" | "edge" | "weak";
  /** Which mask saw it (or "grid" for a weak find). */
  mask: string;
};

export type FinderChoice = {
  cards: CardFind[];
  /** No card was found apart from the photo itself: the whole photo is the card (or nothing is). */
  fillsPhoto: boolean;
  /** The middle card size (share of the photo), 0 when no card was found. */
  middle: number;
};

/**
 * A card is 2.5 by 3.5 inches: short side over long side 0.714. A phone
 * held up to 35 degrees off straight above shortens one direction by up to
 * cos 35 = 0.82, so the photo shows 0.714 x 0.82 = 0.585 (long side
 * shortened) up to 0.714 / 0.82 = 0.87 (short side shortened).
 */
export const CARD_RATIO = 2.5 / 3.5;
const RATIO_MIN = 0.58;
const RATIO_MAX = 0.88;
/**
 * The outline fills its turned rectangle: rounded corners lose under 1
 * percent, and a card seen at the slant above is a trapezoid whose near
 * and far sides differ by up to about 20 percent, which fills its
 * rectangle by about 90 percent; a ragged mask edge loses a little more.
 */
const MIN_FILL = 0.85;
/**
 * The smallest card: a many-cards photo holds at most 30 cards (the most a
 * photo may list, photoCards in the bench and MAX_BOXES of the old
 * finder), and cards laid out with gaps between them cover about half the
 * photo, so one card is at least about 1/60 of it. Anything smaller is
 * print on a card (a logo box, a stat table), not a card.
 */
const MIN_CARD = 1 / 60;
/** A find covering nearly the whole photo is the photo (desk or a card that fills it), not a card on a desk. */
const WHOLE_PHOTO = 0.9;
/**
 * Cards in one photo are the same size. At the slant above, a card on the
 * far side of the photo looks about 0.6 of one on the near side, so a find
 * under half the middle size is not a card, and one up to 1.6 times is
 * still one card; between 1.6 and 2.5 times it is two cards side by side.
 */
const SIZE_MIN = 0.5;
const SIZE_MAX_ONE = 1.6;
const SIZE_MAX_TWO = 2.5;
/** Cards do not overlap; outlines of neighbours may touch, which a turned rectangle turns into a sliver of overlap. */
const MAX_OVERLAP = 0.1;
/**
 * Cut by the photo's edge: at least this share of the outline lies on the
 * photo's border. A card is 2.5 by 3.5 (outline 12): a cut side a quarter
 * of the short side long is 0.6 / 12 = 0.05. A card that only touches the
 * edge with a corner or a slanted side puts far less there.
 */
const CUT_RUN = 0.05;
/** A card cut by the photo's edge: its visible part is no larger than a card of the middle size (with the slant allowance). */
const EDGE_SLACK = 1.2;
/** Print has at least this many times the fine detail of the bare desk (same convention as the old finder, find-cards.ts). */
const PRINT_DETAIL = 2;

// ---------- geometry (in photo pixels, so shapes are true) ----------

function toPx(points: Pt[], w: number, h: number): Pt[] {
  return points.map(([x, y]) => [x * w, y * h]);
}

function polyArea(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[(i + 1) % p.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** Points of a convex polygon in one turning direction (needed for clipping). */
function ccw(p: Pt[]): Pt[] {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[(i + 1) % p.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return s < 0 ? [...p].reverse() : p;
}

/** Area shared by two convex polygons (Sutherland and Hodgman clipping). */
export function overlapArea(a: Pt[], b: Pt[]): number {
  let out = ccw(a);
  const clip = ccw(b);
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const c1 = clip[i]!;
    const c2 = clip[(i + 1) % clip.length]!;
    const side = (p: Pt) => (c2[0] - c1[0]) * (p[1] - c1[1]) - (c2[1] - c1[1]) * (p[0] - c1[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j]!;
      const prev = input[(j + input.length - 1) % input.length]!;
      const sc = side(cur);
      const sp = side(prev);
      if (sc >= 0) {
        if (sp < 0) out.push(cross(prev, cur, sp, sc));
        out.push(cur);
      } else if (sp >= 0) {
        out.push(cross(prev, cur, sp, sc));
      }
    }
  }
  return out.length >= 3 ? polyArea(out) : 0;
}

function cross(p: Pt, q: Pt, sp: number, sq: number): Pt {
  const t = sp / (sp - sq);
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The sides of a rectangle given by four corners in order: [short, long]. */
function sides(p: Pt[]): [number, number] {
  const a = dist(p[0]!, p[1]!);
  const b = dist(p[1]!, p[2]!);
  return a < b ? [a, b] : [b, a];
}

/**
 * Corners in the order top left, top right, bottom right, bottom left: turning
 * clockwise on the photo, starting so the first side is the top one. The cut
 * keeps the card as it lies; turning it upright is a later step (plan D7).
 */
export function orderCorners(p: Pt[]): Pt[] {
  const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
  const cy = p.reduce((s, q) => s + q[1], 0) / p.length;
  // Photo y runs down, so increasing angle is clockwise on screen.
  const round = [...p].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let best = 0;
  let bestY = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = round[i]!;
    const b = round[(i + 1) % 4]!;
    const midY = (a[1] + b[1]) / 2;
    const midX = (a[0] + b[0]) / 2;
    // The top side; between two equally high sides (a card turned 45
    // degrees) the one on the left, so the choice never depends on order.
    if (midY < bestY - 1e-9 || (Math.abs(midY - bestY) <= 1e-9 && midX < (round[best]![0] + round[(best + 1) % 4]![0]) / 2)) {
      best = i;
      bestY = midY;
    }
  }
  // Going clockwise, the top side runs left to right.
  return [0, 1, 2, 3].map((k) => round[(best + k) % 4]!);
}

// ---------- choosing ----------

type Cand = { px: Pt[]; area: number; how: CardFind["how"]; mask: string; fill: number; order: number };

function shapeOk(c: FinderCandidate): boolean {
  return c.ratio >= RATIO_MIN && c.ratio <= RATIO_MAX && c.fill >= MIN_FILL;
}

/**
 * A card cut by the photo's edge: its turned rectangle can reach past the
 * edge, where nothing can be seen, so how much the outline fills is
 * measured against the part of the rectangle inside the photo.
 */
function seenFill(c: FinderCandidate, w: number, h: number): FinderCandidate {
  const rect = toPx(c.corners as Pt[], w, h);
  const whole = polyArea(rect);
  const seen = overlapArea(rect, [[0, 0], [w, 0], [w, h], [0, h]]);
  if (whole <= 0 || seen <= 0 || seen >= whole) return c;
  return { ...c, fill: Math.min(1, (c.fill * whole) / seen) };
}

/**
 * The outline's own four corners (a card seen at a slant is a trapezoid),
 * used only when they hold the whole outline: four corners that cut a
 * corner of the card off enclose less than the outline does. Else the
 * turned rectangle, which always holds it.
 */
function cutCorners(c: FinderCandidate, w: number, h: number): Pt[] {
  const rect = toPx(c.corners as Pt[], w, h);
  if (!c.quad) return rect;
  const quad = toPx(c.quad as Pt[], w, h);
  const qa = polyArea(quad);
  const ra = polyArea(rect);
  const outline = c.fill * ra;
  return ra > 0 && qa >= outline && qa <= ra * 1.02 ? quad : rect;
}

/**
 * Whether another card shaped find holds this one and is under
 * SIZE_MAX_ONE times its size. Two cards are the same size and do not
 * overlap, so the pair is one card and print on it (a picture frame, a
 * name box): the outer one is the card, as print lies inside a card's edge.
 * Only a holder inside the photo replaces a find inside the photo.
 * A find about twice the size is two cards side by side instead (split
 * below), never a holder.
 */
function holder(c: FinderCandidate, others: FinderCandidate[], w: number, h: number): boolean {
  const px = toPx(c.corners as Pt[], w, h);
  const own = polyArea(px);
  // A holder cut by the photo's edge never replaces a find seen whole: its
  // true size cannot be seen, so it may be the card plus desk or clutter.
  return others.some((o) => o !== c && (c.edge || !o.edge) && o.area > c.area * 1.05 && o.area < c.area * SIZE_MAX_ONE &&
    overlapArea(px, toPx(o.corners as Pt[], w, h)) >= (1 - MAX_OVERLAP) * own);
}

/** The two halves of a rectangle cut across its long side. */
function halves(p: Pt[]): [Pt[], Pt[]] {
  const [a, b, c, d] = p as [Pt, Pt, Pt, Pt];
  const mid = (u: Pt, v: Pt): Pt => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
  if (dist(a, b) >= dist(b, c)) {
    const m1 = mid(a, b);
    const m2 = mid(d, c);
    return [[a, m1, m2, d], [m1, b, c, m2]];
  }
  const m1 = mid(b, c);
  const m2 = mid(a, d);
  return [[a, b, m1, m2], [m2, m1, c, d]];
}

/** Upper middle value: with two values, the larger. */
function middleOf(values: number[]): number {
  const s = [...values].sort((x, y) => y - x);
  return s[Math.floor((s.length - 1) / 2)] ?? 0;
}

/**
 * Picks the cards in a photo from the worker's candidates. Deterministic:
 * the same candidates always give the same cards in the same order.
 */
export function chooseCards(raw: FinderRaw): FinderChoice {
  const { width: w, height: h } = raw;
  const photo = w * h;
  const all = raw.finds
    .filter((c) => c.area < WHOLE_PHOTO && c.area >= MIN_CARD * SIZE_MIN)
    .map((c) => ({ ...c, edge: c.edge && c.edgeRun >= CUT_RUN }))
    .map((c, order) => ({ c: c.edge ? seenFill(c, w, h) : c, order }));
  const shaped = all.filter(({ c }) => shapeOk(c) && c.area >= MIN_CARD);
  const printOnCard = new Set(shaped.filter(({ c }) => holder(c, shaped.map((x) => x.c), w, h)).map((x) => x.order));
  const kept = shaped.filter((x) => !printOnCard.has(x.order));
  const inside = kept.filter(({ c }) => !c.edge);
  const base = inside.length > 0 ? inside : kept;
  if (base.length === 0) return { cards: [], fillsPhoto: true, middle: 0 };
  // Every mask that saw a card adds its size, so the size most seen wins.
  const middle = middleOf(base.map(({ c }) => c.area));
  const middleSides = (() => {
    const longPx = Math.sqrt((middle * photo) / CARD_RATIO);
    return [longPx * CARD_RATIO, longPx] as [number, number];
  })();

  const pool: Cand[] = [];
  for (const { c, order } of all) {
    if (printOnCard.has(order)) continue;
    const r = c.area / middle;
    const rect = toPx(c.corners as Pt[], w, h);
    // Two cards side by side, long sides touching, make a rectangle of 5 by
    // 3.5 (ratio 0.7) or, end to end, 2.5 by 7 (ratio 0.36): either way the
    // halves across the long side are cards.
    if (!c.edge && c.fill >= MIN_FILL && r > SIZE_MAX_ONE && r <= SIZE_MAX_TWO) {
      for (const half of halves(rect)) {
        const [s, l] = sides(half);
        const ratio = s / l;
        if (ratio >= RATIO_MIN && ratio <= RATIO_MAX) pool.push({ px: half, area: c.area / 2, how: "split", mask: c.mask, fill: c.fill, order });
      }
      continue;
    }
    if (shapeOk(c)) {
      if (r >= SIZE_MIN && r <= SIZE_MAX_ONE) {
        pool.push({ px: cutCorners(c, w, h), area: c.area, how: c.edge ? "edge" : "mask", mask: c.mask, fill: c.fill, order });
      }
      continue;
    }
    // A card cut by the photo's edge: kept when the part seen is at least
    // half a card and no larger than a whole one, so the rest fits beyond
    // the edge.
    if (c.edge && c.fill >= MIN_FILL && r >= SIZE_MIN && r <= 1) {
      const [s, l] = sides(rect);
      if (s <= middleSides[0] * EDGE_SLACK && l <= middleSides[1] * EDGE_SLACK) {
        pool.push({ px: rect, area: c.area, how: "edge", mask: c.mask, fill: c.fill, order });
      }
    }
  }
  // A double find is also seen as each card alone; a split shares the
  // ranking. Closest to the middle size first, then the fuller outline,
  // then the worker's order, so nested print frames and a card plus a strip
  // of its neighbour lose to the card itself.
  const ranked = pool
    .map((p) => ({ p, key: Math.abs(Math.log(p.area / middle)) }))
    .sort((a, b) => a.key - b.key || b.p.fill - a.p.fill || a.p.order - b.p.order || (a.p.how < b.p.how ? -1 : a.p.how > b.p.how ? 1 : 0))
    .map((x) => x.p);
  const chosen: Cand[] = [];
  for (const p of ranked) {
    const pa = polyArea(p.px);
    const clash = chosen.some((q) => overlapArea(p.px, q.px) > MAX_OVERLAP * Math.min(pa, polyArea(q.px)));
    if (!clash) chosen.push(p);
  }
  if (chosen.length === 0) return { cards: [], fillsPhoto: true, middle: 0 };

  const weak = weakFinds(raw, chosen, middle);
  const cards = [...chosen, ...weak];
  const rowStep = middleSides[0] / 2;
  cards.sort((a, b) => {
    const ca = centre(a.px);
    const cb = centre(b.px);
    return Math.round(ca[1] / rowStep) - Math.round(cb[1] / rowStep) || ca[0] - cb[0];
  });
  return {
    cards: cards.map((p) => ({
      corners: orderCorners(p.px).map(([x, y]): Pt => [round5(x / w), round5(y / h)]),
      area: round5(p.area),
      how: p.how,
      mask: p.mask,
    })),
    fillsPhoto: false,
    middle: round5(middle),
  };
}

function centre(p: Pt[]): Pt {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}

function round5(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}

function inPoly(p: Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]!;
    const [xj, yj] = p[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Second step, for cards with no visible border on a dark desk: a patch of
 * print the size of the other cards that no chosen card explains. The desk's
 * detail is the middle detail of the cells no card covers; print has at
 * least PRINT_DETAIL times that. A patch touching the photo's edge is not
 * used: its true size cannot be seen, and size is the only sign here.
 */
function weakFinds(raw: FinderRaw, chosen: Cand[], middle: number): Cand[] {
  const { cols, rows, cells } = raw.grid;
  if (cells.length !== cols * rows) return [];
  const cw = raw.width / cols;
  const ch = raw.height / rows;
  // Cells a chosen card covers, with one cell around it (the card's own edge).
  const covered = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (let dy = -1; dy <= 1 && !covered[r * cols + c]; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = (c + 0.5 + dx) * cw;
          const y = (r + 0.5 + dy) * ch;
          if (chosen.some((p) => inPoly(p.px, x, y))) {
            covered[r * cols + c] = 1;
            break;
          }
        }
      }
    }
  }
  const desk: number[] = [];
  for (let i = 0; i < cells.length; i++) if (!covered[i]) desk.push(cells[i]!);
  if (desk.length === 0) return [];
  const sorted = [...desk].sort((a, b) => a - b);
  const deskLevel = Math.max(1, sorted[Math.floor(sorted.length / 2)]!);
  const print = new Uint8Array(cols * rows);
  for (let i = 0; i < cells.length; i++) print[i] = !covered[i] && cells[i]! >= PRINT_DETAIL * deskLevel ? 1 : 0;

  const cellArea = 1 / (cols * rows);
  const seen = new Uint8Array(cols * rows);
  const out: Cand[] = [];
  for (let start = 0; start < cells.length; start++) {
    if (!print[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let n = 0;
    let c0 = cols, c1 = -1, r0 = rows, r1 = -1;
    let edge = false;
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const r = Math.floor(i / cols);
      const c = i % cols;
      c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
      if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) edge = true;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const j = rr * cols + cc;
        if (print[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (edge) continue;
    const boxArea = (c1 - c0 + 1) * (r1 - r0 + 1) * cellArea;
    // The patch must be of a card's size and shape.
    if (boxArea < SIZE_MIN * middle || boxArea > SIZE_MAX_ONE * middle) continue;
    const bw = (c1 - c0 + 1) * cw;
    const bh = (r1 - r0 + 1) * ch;
    const ratio = Math.min(bw, bh) / Math.max(bw, bh);
    if (ratio < RATIO_MIN || ratio > RATIO_MAX) continue;
    const px: Pt[] = [[c0 * cw, r0 * ch], [(c1 + 1) * cw, r0 * ch], [(c1 + 1) * cw, (r1 + 1) * ch], [c0 * cw, (r1 + 1) * ch]];
    if (chosen.some((p) => overlapArea(px, p.px) > MAX_OVERLAP * Math.min(polyArea(px), polyArea(p.px)))) continue;
    out.push({ px, area: boxArea, how: "weak", mask: "grid", fill: n * cellArea / boxArea, order: start });
  }
  return out;
}
