import sharp from "sharp";
import type { Box, RecognitionPhoto } from "@/lib/recognition/types";
import { CUT_BLANK, maskCard, untilt, workerPhoto, type CardCut } from "./cut-out";
import type { CardShape } from "./find-cards";
import { chooseCards, type CardFind } from "./find-quads";
import { GIVEN_NAMES } from "./given-names";
import { backSigns, looksLikeBack, swapSides, type BackSign } from "./multi";
import { mergeLines, type OcrResult, type OptionalPass, type ReadOptions, type ReadTrace, type ReadView } from "./ocr";
import type { PictureEngine } from "./ocr-worker";
import { KEY_FIELDS } from "./evidence";
import { parseCardText } from "./parse";

/**
 * One pipeline for every side of every card (task 6 of the reading rebuild,
 * plan D5 to D10). Each side goes through the same stages, each measured:
 * 1. find: the worker's outlines, chosen by card facts (find-quads.ts). Many
 *    cards: the old finder (find-cards.ts) only when the new one finds none.
 * 2. cut: each card cut out along its corners and made straight by the
 *    worker. One card scans: exactly one card found is cut; otherwise the
 *    whole photo is the card, read as before.
 * 3. read, turn and passes (ocr.ts): the whole card, the upright re-read when
 *    the text lines say it is turned, the corners of a back, the border
 *    strips, the name line, the optional ones dropped last first when the
 *    scan's time runs short.
 * 4. side: front or back from the text alone (multi.ts); a one card scan
 *    whose front photo reads as a back is swapped.
 * Everything is written to the record the reading trace prints.
 */

type Pt = [number, number];

/** How a side was found: the new finder (a card outline, or a weak print patch), the old finder, or the whole photo. */
export type FoundBy = "outline" | "weak" | "old" | "whole";

/** One card side as read, with what each stage did. */
export type SideRecord = {
  /** The photo's place in the request. */
  photo: number;
  /** One card scans: the role the photo was sent as. */
  sentAs?: "front" | "back";
  foundBy: FoundBy;
  /** The new finder's kind of find (see CardFind). */
  how?: CardFind["how"];
  /** The card's corners in the photo (fractions, top left first, clockwise), when cut straight. */
  corners: Pt[] | null;
  /** The card's upright box in the photo; null when the whole photo was read. */
  box: Box | null;
  /** How the stored picture is made from the photo (many cards). */
  cut?: CardCut;
  turn: 0 | 90 | 180 | 270;
  turnTrusted: boolean;
  /** Front or back, from the text (plan D8), and the signs for it. */
  back: boolean;
  /** The reader was asked about the back after its first read and said yes (the corners were read). */
  askedBack: boolean;
  signs: BackSign[];
  text: OcrResult | null;
  seconds: { cut: number; read: number };
  /** Optional passes dropped for time, or because the base reads were complete. */
  skipped: OptionalPass[];
  /** One card scans: the base reads already held player, year, brand and number, each sure, so the optional passes were skipped. */
  baseComplete?: boolean;
  /** One card scans: the straight cut was not read, it would not end before the hard stop (plan D10). */
  cutDropped?: boolean;
};

export type PhotoRecord = {
  photo: number;
  finder: "new" | "old" | "none";
  found: number;
  how: CardFind["how"][];
  fillsPhoto: boolean;
  seconds: number;
};

export type SidesResult = {
  mode: "single" | "multi";
  photos: PhotoRecord[];
  sides: SideRecord[];
  /** One card scan: the photo sent as the front reads as the back (plan D8). */
  swapped: boolean;
  /** The time the scan was given for its reading (plan D10), and what it took. */
  budgetSeconds: number;
  seconds: number;
};

export type PipelineDeps = {
  /** The text reader; null when this picture gave no text. A reader that is down throws. */
  read: (image: Buffer, options?: ReadOptions) => Promise<OcrResult | null>;
  pictures: PictureEngine;
  /** The old finder, asked only when the new one finds nothing (many cards). */
  findShapes: (image: Buffer) => Promise<CardShape[]>;
  /** The old finder's tilt of a cut-out (its fallback path only). */
  tilt: (image: Buffer) => Promise<number>;
  clock: () => number;
  /** A failure that must end the scan (the reader is down) rather than lose one side. */
  fatal: (err: unknown) => boolean;
};

/**
 * Time budget (plan D10). One card scan: 30 seconds to aim for, 45 at most;
 * optional passes are dropped so the scan stays inside the 45. Many cards:
 * 150 seconds for five cards on two photos, that is 15 a side found (20 a
 * card or less when only one side of each is photographed).
 */
export const SINGLE_BUDGET_MS = 45_000;
export const SIDE_BUDGET_MS = 15_000;
const MAX_CARDS_PER_PHOTO = 30;
/** Cards turned less than this are read as they are (old finder path). */
const MIN_STRAIGHTEN_DEG = 5;
/** Reads each optional pass makes: four corners, three strips, one name line. */
const PASS_READS: Record<OptionalPass, number> = { corners: 4, strips: 3, name: 1 };
const PASS_NAME: Record<OptionalPass, ReadTrace["passes"][number]["pass"]> = { corners: "corner", strips: "strip", name: "name" };

/**
 * Which optional passes still fit. Each side gets an even share of the time
 * left; a pass is made when its cost, as measured on the earlier passes of
 * this scan (the same pass, else its reads times the mean read), fits in
 * what is left of the side's share. Before anything is measured every pass
 * is made. Passes are asked in the order of plan D9, and once one is
 * dropped the later ones of that side are dropped too: they go last first.
 */
class Budget {
  private sideEnd = Infinity;
  private dropped = false;
  private readonly spent = new Map<string, { seconds: number; reads: number }>();
  constructor(private readonly endsAt: number, private readonly clock: () => number) {}

  startSide(sidesLeft: number) {
    const now = this.clock();
    this.sideEnd = now + Math.max(0, this.endsAt - now) / Math.max(1, sidesLeft);
    this.dropped = false;
  }

  /** The mean seconds of one read so far, in ms; 0 before anything is measured. */
  private meanRead(): number {
    let s = 0;
    let r = 0;
    for (const v of this.spent.values()) { s += v.seconds; r += v.reads; }
    return r > 0 ? (s / r) * 1000 : 0;
  }

  allow = (pass: OptionalPass): boolean => {
    if (this.dropped) return false;
    const left = Math.min(this.sideEnd, this.endsAt) - this.clock();
    const same = this.spent.get(PASS_NAME[pass]);
    const cost = same && same.reads > 0 ? (same.seconds / same.reads) * PASS_READS[pass] * 1000 : this.meanRead() * PASS_READS[pass];
    if (cost > left) this.dropped = true;
    return !this.dropped;
  };

  /**
   * The hard stop (plan D10): an optional read of `reads` reads (the straight
   * cut of a one card side: its whole read and its upright re-read) is made
   * only when, at the reads' mean measured cost, it ends before the scan's
   * time runs out.
   */
  allowRead(reads: number): boolean {
    return this.clock() + this.meanRead() * reads <= this.endsAt;
  }

  learn(trace: ReadTrace | undefined) {
    for (const p of trace?.passes ?? []) {
      const was = this.spent.get(p.pass) ?? { seconds: 0, reads: 0 };
      this.spent.set(p.pass, { seconds: was.seconds + p.seconds, reads: was.reads + p.reads });
    }
  }
}

function boxOfCorners(c: Pt[]): Box {
  const xs = c.map((p) => Math.min(1, Math.max(0, p[0])));
  const ys = c.map((p) => Math.min(1, Math.max(0, p[1])));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Some print was read: a line of three letters or digits. */
export function hasPrint(read: OcrResult | null): boolean {
  return (read?.lines ?? []).some((l) => (l.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3);
}

const NAME_SUFFIXES = new Set(["JR", "SR", "II", "III", "IV"]);
/**
 * Plan D9 pass 5: the front's name line is read again enlarged when it was
 * read under this confidence.
 */
const NAME_SURE = 0.9;
/** A glued name: a known given name and at least this many more letters (a surname). */
const GLUED_REST = 3;

function capsLetters(s: string): string[] {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().split(/[^\p{L}]+/u).filter(Boolean);
}

/**
 * The front's name line, when it should be read again (plan D9 pass 5): the
 * line showing the surname of the name the front gives, or, when the front
 * gives none, a line that is one word of capitals starting with a known
 * given name ("GREGHARRIS": the reader often loses the space of a name in
 * large letters, owner scans 15 and 16). Only when it was read under 0.9 or
 * without its space. Null on a back or when nothing fits.
 */
export function nameLineToReread(read: OcrResult): Box | null {
  if (looksLikeBack(read)) return null;
  const player = parseCardText(read, null).player;
  const words = player ? capsLetters(player).filter((w) => !NAME_SUFFIXES.has(w)) : [];
  const surname = words.at(-1) ?? null;
  let best: { box: Box; weight: number; glued: boolean; conf: number } | null = null;
  for (const l of read.lines) {
    const ws = capsLetters(l.text);
    let glued = false;
    let shows = false;
    if (surname) {
      const i = ws.findIndex((w) => w === surname || (w.endsWith(surname) && w.length > surname.length));
      shows = i >= 0;
      glued = shows && ws[i] !== surname;
    } else if (ws.length === 1 && /^\p{Lu}+$/u.test(l.text.trim())) {
      const w = ws[0]!;
      for (let k = 2; k <= w.length - GLUED_REST; k++) {
        if (GIVEN_NAMES.has(w.slice(0, k).toLowerCase())) { shows = true; glued = true; break; }
      }
    }
    if (!shows) continue;
    const weight = l.confidence * l.text.length;
    if (!best || weight > best.weight) best = { box: l.box, weight, glued, conf: l.confidence };
  }
  if (!best || (!best.glued && best.conf >= NAME_SURE)) return null;
  return best.box;
}

/**
 * Reads every side of a scan's photos. Mode "single": one card, its front
 * and back photo. Mode "multi": every card found in every photo.
 */
export async function readSides(photos: RecognitionPhoto[], mode: "single" | "multi", deps: PipelineDeps): Promise<SidesResult> {
  const started = deps.clock();
  const seconds = (t0: number) => Math.round((deps.clock() - t0) / 10) / 100;
  const photoRecords: PhotoRecord[] = [];
  // 1. Find, every photo first, so the time budget knows how many sides there are.
  type Plan = { photo: number; png: Buffer | null; cards: CardFind[]; old: CardShape[] };
  let size: [number, number] = [1, 1];
  const plans: Plan[] = [];
  for (const [index, photo] of photos.entries()) {
    const t0 = deps.clock();
    let png: Buffer | null = null;
    let cards: CardFind[] = [];
    let fills = true;
    try {
      png = await workerPhoto(photo.data);
      const raw = await deps.pictures.find(png);
      size = [raw.width, raw.height];
      const choice = chooseCards(raw);
      // Cut with a margin, so print along the card's very edge is never cut off.
      cards = choice.cards.slice(0, MAX_CARDS_PER_PHOTO).map((c) => ({ ...c, corners: withMargin(c.corners, size) }));
      fills = choice.fillsPhoto;
    } catch (err) {
      if (deps.fatal(err)) throw err;
      cards = [];
    }
    let old: CardShape[] = [];
    let finder: PhotoRecord["finder"] = cards.length > 0 ? "new" : "none";
    // Plan D5: the old finder only as the fallback when the new one finds nothing (many cards).
    if (mode === "multi" && cards.length === 0) {
      try {
        old = (await deps.findShapes(photo.data)).slice(0, MAX_CARDS_PER_PHOTO);
      } catch {
        old = [];
      }
      if (old.length > 0) finder = "old";
    }
    // One card scans: exactly one card found is cut out; none or several, the whole photo is the card.
    if (mode === "single" && cards.length !== 1) cards = [];
    plans.push({ photo: index, png, cards, old });
    photoRecords.push({
      photo: index, finder, found: finder === "new" ? cards.length : old.length, how: cards.map((c) => c.how),
      fillsPhoto: fills, seconds: seconds(t0),
    });
  }
  const sideCount = plans.reduce((n, p) => n + Math.max(1, p.cards.length || p.old.length), 0);
  const budgetMs = mode === "single" ? SINGLE_BUDGET_MS : SIDE_BUDGET_MS * sideCount;
  const budget = new Budget(started + budgetMs, deps.clock);
  let sidesLeft = sideCount;

  const sides: SideRecord[] = [];
  // One card scans (plan D6a): the whole photo read as before is the base;
  // the straight cut and its passes only add to it.
  if (mode === "single") sides.push(...(await readSingleSides(photos, plans, deps, budget)));
  for (const plan of mode === "single" ? [] : plans) {
    const photo = photos[plan.photo]!;
    const sentAs = undefined;
    const oneCardOptions = (): ReadOptions => ({
      strips: true,
      nameLine: nameLineToReread,
      allow: budget.allow,
    });
    // 2 and 3. Cut straight by the new finder's corners, then read.
    if (plan.cards.length > 0 && plan.png) {
      for (const card of plan.cards) {
        budget.startSide(sidesLeft--);
        const t0 = deps.clock();
        let text: OcrResult | null = null;
        let askedBack = false;
        let cutSeconds = 0;
        let readSeconds = 0;
        try {
          const png = await deps.pictures.warp(plan.png, card.corners);
          cutSeconds = seconds(t0);
          const t1 = deps.clock();
          text = await deps.read(png, {
            ...oneCardOptions(), cut: true,
            backIf: (first) => (askedBack = looksLikeBack(first)),
          });
          readSeconds = seconds(t1);
        } catch (err) {
          if (deps.fatal(err)) throw err;
          text = null;
        }
        budget.learn(text?.trace);
        const box = boxOfCorners(card.corners);
        sides.push({
          photo: plan.photo, sentAs, foundBy: card.how === "weak" ? "weak" : "outline", how: card.how,
          corners: card.corners, box, cut: { box, outline: card.corners, tilt: 0, corners: card.corners },
          turn: text?.fix?.turn ?? 0, turnTrusted: text?.fix?.turnTrusted ?? false,
          back: askedBack || looksLikeBack(text), askedBack, signs: backSigns(text), text,
          seconds: { cut: cutSeconds, read: readSeconds }, skipped: text?.trace?.skipped ?? [],
        });
      }
      continue;
    }
    // Many cards, the old finder's cut-outs: read exactly as before (the fallback of plan D5).
    if (plan.old.length > 0) {
      for (const shape of plan.old) {
        budget.startSide(sidesLeft--);
        const t0 = deps.clock();
        let text: OcrResult | null = null;
        let askedBack = false;
        let cut: CardCut | undefined;
        let cutSeconds = 0;
        try {
          const made = await oldCutOut(photo, shape, deps.tilt);
          cut = made.cut;
          cutSeconds = seconds(t0);
          text = await deps.read(await sharp(made.png).jpeg({ quality: 90 }).toBuffer(), { backIf: (first) => (askedBack = looksLikeBack(first)) });
        } catch (err) {
          if (deps.fatal(err)) throw err;
          text = null;
        }
        budget.learn(text?.trace);
        sides.push({
          photo: plan.photo, foundBy: "old", corners: null, box: shape.box, cut,
          turn: text?.fix?.turn ?? 0, turnTrusted: text?.fix?.turnTrusted ?? false,
          back: askedBack || looksLikeBack(text), askedBack, signs: backSigns(text), text,
          seconds: { cut: cutSeconds, read: Math.max(0, seconds(t0) - cutSeconds) }, skipped: text?.trace?.skipped ?? [],
        });
      }
      continue;
    }
    // Nothing found: the whole photo is the card, one plain read as before.
    sides.push(await readWhole(photo, plan.photo, sentAs, deps, budget, sidesLeft--, null));
  }

  // 4. Front or back from the text (plan D8).
  let swapped = false;
  if (mode === "single") {
    const front = sides.find((s) => s.sentAs === "front");
    const back = sides.find((s) => s.sentAs === "back");
    swapped = Boolean(front && back && swapSides(front.text, back.text));
  }
  return { mode, photos: photoRecords, sides, swapped, budgetSeconds: budgetMs / 1000, seconds: seconds(started) };
}

/** Many cards, nothing found in a photo: the whole photo read once, as before. */
async function readWhole(
  photo: RecognitionPhoto, index: number, sentAs: "front" | "back" | undefined, deps: PipelineDeps, budget: Budget, sidesLeft: number,
  options: ReadOptions | null,
): Promise<SideRecord> {
  budget.startSide(sidesLeft);
  const t0 = deps.clock();
  const text = options ? await deps.read(photo.data, options) : await deps.read(photo.data);
  budget.learn(text?.trace);
  return {
    photo: index, sentAs, foundBy: "whole", corners: null, box: null,
    turn: text?.fix?.turn ?? 0, turnTrusted: text?.fix?.turnTrusted ?? false,
    back: false, askedBack: false, signs: backSigns(text), text,
    seconds: { cut: 0, read: Math.round((deps.clock() - t0) / 10) / 100 }, skipped: text?.trace?.skipped ?? [],
  };
}

/** One photo of a one card scan, with its base read once made. */
type SingleStep = {
  photo: RecognitionPhoto;
  index: number;
  sentAs: "front" | "back";
  png: Buffer | null;
  card: CardFind | null;
  base: OcrResult | null;
  baseSeconds: number;
};

/** The base reads already hold player, year, brand and number, each sure (two signs, evidence.ts). */
function baseComplete(steps: SingleStep[]): boolean {
  const front = steps.find((s) => s.sentAs === "front")?.base ?? null;
  const back = steps.find((s) => s.sentAs === "back")?.base ?? null;
  if (!front && !back) return false;
  const c = parseCardText(front, back).certainty;
  return KEY_FIELDS.every((f) => c[f] === "sure");
}

/**
 * The sides of a one card scan (plan D6a, decided after the task 6 bench:
 * the cut alone lost right fields on four sets). The base is each whole
 * photo read exactly as before (front: one card; back: one card with its
 * corners), photo by photo in the order sent. With one card found, the
 * card is then also cut out straight and read with the passes of plan D9;
 * its lines only add to the base (mergeLines: added where the base has no
 * line, replacing only with more letters at the same or higher confidence).
 * With no card found the passes run on the base read itself, under the same
 * rule. The stored picture and the turn come from the cut when there is one.
 * Time (plan D10): the optional passes are skipped when what is read so
 * far (the earlier photo as merged, this photo's base read) already holds
 * player, year, brand and number with two signs each (the passes can only
 * add lines, and nothing is left to find); a cut read is made only when it
 * fits before the hard stop.
 */
async function readSingleSides(photos: RecognitionPhoto[], plans: { photo: number; png: Buffer | null; cards: CardFind[] }[], deps: PipelineDeps, budget: Budget): Promise<SideRecord[]> {
  const steps: SingleStep[] = plans.map((plan) => {
    const photo = photos[plan.photo]!;
    return {
      photo, index: plan.photo, sentAs: photo.role === "back" ? "back" : "front", png: plan.png,
      card: plan.png ? (plan.cards[0] ?? null) : null, base: null, baseSeconds: 0,
    };
  });
  let left = steps.length;
  let complete = false;
  const passes: ReadOptions = {
    strips: true,
    nameLine: nameLineToReread,
    allow: (pass) => !complete && budget.allow(pass),
  };
  const out: SideRecord[] = [];
  for (const st of steps) {
    budget.startSide(left--);
    const t0 = deps.clock();
    const card = st.card;
    // 1. The base read. Its passes (no card found) and the cut's are skipped
    // when what is read so far already holds the four key fields, each sure.
    const baseOptions: ReadOptions = st.sentAs === "back" ? { back: true, oneCard: true } : { oneCard: true };
    complete = baseComplete(steps);
    st.base = await deps.read(st.photo.data, card ? baseOptions : { ...baseOptions, ...passes });
    budget.learn(st.base?.trace);
    st.baseSeconds = seconds(deps, t0);
    complete = baseComplete(steps);
    let text = st.base;
    let cutText: OcrResult | null = null;
    let cutSeconds = 0;
    let readSeconds = 0;
    let cutDropped = false;
    // 2. The straight cut, with its passes; the hard stop: its whole read and its upright re-read must fit.
    if (card && st.png) {
      cutDropped = !budget.allowRead(2);
      if (!cutDropped) {
        const t1 = deps.clock();
        try {
          const cut = await deps.pictures.warp(st.png, card.corners);
          cutSeconds = seconds(deps, t1);
          const t2 = deps.clock();
          cutText = await deps.read(cut, { ...passes, cut: true });
          readSeconds = seconds(deps, t2);
        } catch (err) {
          if (deps.fatal(err)) throw err;
          cutText = null;
        }
        budget.learn(cutText?.trace);
      }
      if (text && cutText && hasPrint(cutText)) {
        const baseView = text.view ?? { region: null, turn: 0 };
        const cutView = cutText.view ?? { region: null, turn: 0 };
        const extra = cutText.lines.flatMap((l) => {
          const box = cutToBase(l.box, cutView, card.corners, baseView);
          return box ? [{ ...l, box }] : [];
        });
        text = mergeLines(text, extra);
      } else if (!text && hasPrint(cutText)) {
        text = cutText;
      }
      // What the next photo's check sees: this side as merged.
      st.base = text;
    }
    const useCut = cutText != null && hasPrint(cutText);
    const box = useCut ? boxOfCorners(card!.corners) : null;
    const how = useCut ? cutText! : text;
    out.push({
      photo: st.index, sentAs: st.sentAs, foundBy: useCut ? (card!.how === "weak" ? "weak" : "outline") : "whole", how: useCut ? card!.how : undefined,
      corners: useCut ? card!.corners : null, box,
      turn: how?.fix?.turn ?? 0, turnTrusted: how?.fix?.turnTrusted ?? false,
      back: looksLikeBack(text), askedBack: false, signs: backSigns(text),
      text: text && useCut ? { ...text, fix: cutText!.fix } : text,
      seconds: { cut: cutSeconds, read: st.baseSeconds + readSeconds },
      skipped: [...new Set([...(text?.trace?.skipped ?? []), ...(cutText?.trace?.skipped ?? [])])],
      ...(complete ? { baseComplete: true } : {}),
      ...(cutDropped ? { cutDropped: true } : {}),
    });
  }
  return out;
}

function seconds(deps: PipelineDeps, t0: number): number {
  return Math.round((deps.clock() - t0) / 10) / 100;
}

/** A point of a picture turned `turn` degrees clockwise (fractions). */
function turnPoint([x, y]: Pt, turn: 0 | 90 | 180 | 270): Pt {
  if (turn === 90) return [1 - y, x];
  if (turn === 180) return [1 - x, 1 - y];
  if (turn === 270) return [y, 1 - x];
  return [x, y];
}

const UNTURN = { 0: 0, 90: 270, 180: 180, 270: 90 } as const;

/**
 * A line box of the cut card's read placed on the base read's picture: back
 * through the cut read's turn, through the card's four corners onto the
 * photo, then onto the base read's crop and turn.
 */
export function cutToBase(box: Box, cutView: ReadView, corners: Pt[], baseView: ReadView): Box | null {
  const [c0, c1, c2, c3] = corners as [Pt, Pt, Pt, Pt];
  const pts: Pt[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]].map((p) => {
    let [u, v] = turnPoint(p as Pt, UNTURN[cutView.turn]);
    if (cutView.region) [u, v] = [cutView.region.x + u * cutView.region.w, cutView.region.y + v * cutView.region.h];
    // Where (u, v) of the straight card lies on the photo, between its four corners.
    let x = (1 - u) * (1 - v) * c0[0] + u * (1 - v) * c1[0] + u * v * c2[0] + (1 - u) * v * c3[0];
    let y = (1 - u) * (1 - v) * c0[1] + u * (1 - v) * c1[1] + u * v * c2[1] + (1 - u) * v * c3[1];
    if (baseView.region) [x, y] = [(x - baseView.region.x) / baseView.region.w, (y - baseView.region.y) / baseView.region.h];
    return turnPoint([x, y], baseView.turn);
  });
  const xs = pts.map((p) => Math.min(1, Math.max(0, p[0])));
  const ys = pts.map((p) => Math.min(1, Math.max(0, p[1])));
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  return w > 0 && h > 0 ? { x: x0, y: y0, w, h } : null;
}

/**
 * A card's margin for the straight cut: each side pushed out by this share
 * of the card's long side. A finder's outline may lie just inside the
 * card's edge, and some backs print along the very edge (the copyright line
 * up the side of a 1993 Fleer Ultra back, owner scan 10).
 */
const CUT_MARGIN = 0.03;

/** Four corners (fractions of a photo of `size` pixels) moved out by CUT_MARGIN of the long side, kept on the photo. */
export function withMargin(corners: Pt[], size: [number, number]): Pt[] {
  const [W, H] = size;
  const px = corners.map(([x, y]): Pt => [x * W, y * H]);
  const len = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const long = Math.max(len(px[0]!, px[1]!), len(px[1]!, px[2]!));
  const m = CUT_MARGIN * long;
  return px.map((p, i) => {
    const prev = px[(i + 3) % 4]!;
    const next = px[(i + 1) % 4]!;
    const away = (q: Pt): Pt => { const d = len(p, q) || 1; return [(p[0] - q[0]) / d, (p[1] - q[1]) / d]; };
    const a = away(prev);
    const b = away(next);
    return [Math.min(1, Math.max(0, (p[0] + m * (a[0] + b[0])) / W)), Math.min(1, Math.max(0, (p[1] + m * (a[1] + b[1])) / H))];
  });
}

/**
 * The old finder's cut-out (12R.7): its box, everything outside its outline
 * painted plain, turned straight by its tilt. Only for the fallback.
 */
async function oldCutOut(photo: RecognitionPhoto, shape: CardShape, tiltOf: (image: Buffer) => Promise<number>): Promise<{ png: Buffer; cut: CardCut }> {
  const masked = await maskCard(photo.data, shape.box, shape.outline);
  let tilt = 0;
  try {
    const t = await tiltOf(masked);
    if (Number.isFinite(t) && Math.abs(t) >= MIN_STRAIGHTEN_DEG) tilt = t;
  } catch {
    tilt = 0;
  }
  const cut: CardCut = { box: shape.box, outline: shape.outline, tilt };
  return { png: await untilt(masked, tilt, CUT_BLANK), cut };
}
