import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { RecognitionPhoto } from "@/lib/recognition/types";
import type { OcrResult, PictureEngine, TextReader } from "@/lib/free/ocr";
import type { CardShape } from "@/lib/free/find-cards";
import { FinderRawSchema, type FinderRaw } from "@/lib/free/find-quads";

/**
 * Card photo fixtures and their recorded text. The recording lets parsing
 * tests run fast and exactly on what the real reader returned. To record it
 * again after a change to the reader, run the real reader test with UPDATE_OCR=1
 * (it needs a Python with rapidocr, see ocr/README.txt):
 *   UPDATE_OCR=1 OCR_TEST_PYTHON=/path/to/python npx vitest run src/lib/free/ocr.integration.test.ts
 */

const DIR = path.join(process.cwd(), "tests", "fixtures", "cards");

export type CardFixture = { name: string; front: string; back: string; recording: string; frontSize: [number, number]; backSize: [number, number] };
/** `reads`: every read in the order made (the pipeline reads each photo whole, then its cut card), for the replay. */
export type RecordedOcr = { front: OcrResult; back: OcrResult; reads?: OcrResult[] };

export const GRIFFEY: CardFixture = {
  name: "griffey-1990-topps",
  front: path.join(DIR, "griffey-1990-topps-front.jpg"),
  back: path.join(DIR, "griffey-1990-topps-back.jpg"),
  recording: path.join(DIR, "griffey-1990-topps.ocr.json"),
  frontSize: [554, 1200],
  backSize: [1200, 554],
};

export const updatingOcr = process.env.UPDATE_OCR === "1";

export function fixturePhotos(card: CardFixture): RecognitionPhoto[] {
  return [
    { role: "front", data: fs.readFileSync(card.front), width: card.frontSize[0], height: card.frontSize[1] },
    { role: "back", data: fs.readFileSync(card.back), width: card.backSize[0], height: card.backSize[1] },
  ];
}

/** Reads both sides with the given reader and, with UPDATE_OCR=1, writes the recording. */
export async function readFixture(card: CardFixture, reader: TextReader): Promise<RecordedOcr> {
  const front = await reader.read(fs.readFileSync(card.front));
  const back = await reader.read(fs.readFileSync(card.back), { back: true });
  const result = { front, back };
  if (updatingOcr) fs.writeFileSync(card.recording, `${JSON.stringify(result, null, 1)}\n`);
  return result;
}

/** The recorded text of both sides, as the real reader returned it. */
export function recordedOcr(card: CardFixture): RecordedOcr {
  return JSON.parse(fs.readFileSync(card.recording, "utf8")) as RecordedOcr;
}

const REAL_DIR = path.join(process.cwd(), "tests", "fixtures", "real-cards");

/** The owner's four real cards (answers in tests/fixtures/real-cards/answers.json). */
export const REAL_CARDS = ["griffey", "hardaway", "milacki", "mills"] as const;
export type RealCard = (typeof REAL_CARDS)[number];

export function realCardFiles(id: RealCard) {
  return {
    front: path.join(REAL_DIR, `${id}-front.avif`),
    back: path.join(REAL_DIR, `${id}-back.avif`),
    recording: path.join(REAL_DIR, `${id}.ocr.json`),
  };
}

/** A photo as the reading bench passes it on: turned upright and saved as JPEG (quality 90). */
async function asUploaded(file: string): Promise<Buffer> {
  return sharp(fs.readFileSync(file)).rotate().jpeg({ quality: 90 }).toBuffer();
}

/** Reads a real card's two photos as the bench and recognizer do and, with UPDATE_OCR=1, writes the recording. */
export async function readRealCard(id: RealCard, reader: TextReader): Promise<RecordedOcr> {
  const files = realCardFiles(id);
  const front = await reader.read(await asUploaded(files.front));
  const back = await reader.read(await asUploaded(files.back), { back: true });
  const result = { front, back };
  if (updatingOcr) fs.writeFileSync(files.recording, `${JSON.stringify(result, null, 1)}\n`);
  return result;
}

/** The recorded reader output for one of the owner's real cards. */
export function recordedRealCard(id: RealCard): RecordedOcr {
  return JSON.parse(fs.readFileSync(realCardFiles(id).recording, "utf8")) as RecordedOcr;
}

/**
 * The owner's many-cards try (12R.7): one photo of two fronts, one of their
 * backs. The recording keeps the cards the finder found in each photo and
 * what the real reader read on each card, in the order read.
 */
export const MULTI_PHOTOS = [path.join(REAL_DIR, "multi-fronts.jpg"), path.join(REAL_DIR, "multi-backs.jpg")] as const;
export const MULTI_RECORDING = path.join(REAL_DIR, "multi.ocr.json");
export type MultiRecording = {
  shapes: CardShape[][]; reads: OcrResult[];
  /** Recorded through the pipeline (task 6): the cards found in each photo; `shapes` is then empty. */
  found?: number[];
};

export async function multiPhotos(): Promise<RecognitionPhoto[]> {
  const out: RecognitionPhoto[] = [];
  for (const file of MULTI_PHOTOS) {
    const data = fs.readFileSync(file);
    const meta = await sharp(data).metadata();
    out.push({ role: "source", data, width: meta.width ?? 0, height: meta.height ?? 0 });
  }
  return out;
}

export function recordedMulti(): MultiRecording {
  return JSON.parse(fs.readFileSync(MULTI_RECORDING, "utf8")) as MultiRecording;
}

/**
 * The owner's live scans of 2026-11-25 (owner scans 8 to 12), the photos
 * exactly as the scan queue gave them to the reader. Answers in
 * tests/fixtures/real-cards/answers.json (ids live8-many, live9-front-twice,
 * live10-hardaway, live11-milacki, live12-mills). Recorded with UPDATE_OCR=1
 * by owner-live.integration.test.ts.
 */
export const LIVE_SINGLES = ["live9", "live10", "live11", "live12"] as const;
export type LiveSingle = (typeof LIVE_SINGLES)[number];

/**
 * The owner's scans 14 to 16 of 2026-12-07 (Belliard, Harris, Jordan), kept
 * with their recorded reader text. Their truth is in
 * /agent/reading-bench/owner-live/answers.json (bench only, not in the
 * default set). Tests on them check the reader's text, never a reading rule.
 */
export const LIVE_NEW_SINGLES = ["live14", "live15", "live16"] as const;
export type LiveNewSingle = (typeof LIVE_NEW_SINGLES)[number];

export function liveSingleFiles(id: LiveSingle | LiveNewSingle) {
  return {
    front: path.join(REAL_DIR, `${id}-front.jpg`),
    back: path.join(REAL_DIR, `${id}-back.jpg`),
    recording: path.join(REAL_DIR, `${id}.ocr.json`),
  };
}

async function asStored(file: string, role: RecognitionPhoto["role"]): Promise<RecognitionPhoto> {
  const data = fs.readFileSync(file);
  const meta = await sharp(data).metadata();
  return { role, data, width: meta.width ?? 0, height: meta.height ?? 0 };
}

/** A live one card scan's two photos, front then back, as stored. */
export async function liveSinglePhotos(id: LiveSingle | LiveNewSingle): Promise<RecognitionPhoto[]> {
  const files = liveSingleFiles(id);
  return [await asStored(files.front, "front"), await asStored(files.back, "back")];
}

export function recordedLiveSingle(id: LiveSingle | LiveNewSingle): RecordedOcr {
  return JSON.parse(fs.readFileSync(liveSingleFiles(id).recording, "utf8")) as RecordedOcr;
}

/** Owner scan 8: three photos of three cards, fronts and backs mixed, in the order sent. */
export const LIVE_MANY_PHOTOS = [0, 1, 2].map((i) => path.join(REAL_DIR, `live8-${i}.jpg`));
export const LIVE_MANY_RECORDING = path.join(REAL_DIR, "live8.ocr.json");

export async function liveManyPhotos(): Promise<RecognitionPhoto[]> {
  const out: RecognitionPhoto[] = [];
  for (const file of LIVE_MANY_PHOTOS) out.push(await asStored(file, "source"));
  return out;
}

export function recordedLiveMany(): MultiRecording {
  return JSON.parse(fs.readFileSync(LIVE_MANY_RECORDING, "utf8")) as MultiRecording;
}

/** The card finder's recorded candidates for one photo of the owner's scans (tests/fixtures/finder, task 5). */
export function recordedFinder(name: string): FinderRaw {
  const file = path.join(process.cwd(), "tests", "fixtures", "finder", `${name}.json`);
  return FinderRawSchema.parse((JSON.parse(fs.readFileSync(file, "utf8")) as { raw: unknown }).raw);
}

/** The finder fixture names of a live scan's photos, in the order sent. */
export function liveFinderNames(id: LiveSingle | LiveNewSingle | "live8"): string[] {
  const n = id.replace("live", "scan");
  return id === "live8" ? [0, 1, 2].map((i) => `${n}-${i}-source`) : [`${n}-0-front`, `${n}-1-back`];
}

/**
 * The worker's picture jobs replayed: each find answers with the next
 * recorded candidates, each cut with a small grey picture (the replayed
 * reader does not look at it). No Python.
 */
export function replayPictures(raws: FinderRaw[]): PictureEngine & { cuts: [number, number][][] } {
  let n = 0;
  const cuts: [number, number][][] = [];
  return {
    cuts,
    async find() { return raws[n++] ?? { width: 100, height: 100, finds: [], grid: { cols: 1, rows: 1, cells: [0] } }; },
    async warp(_png, corners) {
      cuts.push(corners);
      return sharp({ create: { width: 250, height: 350, channels: 3, background: "#808080" } }).png().toBuffer();
    },
  };
}
