// Copies an owner scan's photos into a reading bench set and adds an entry
// to that set's answers.json, with every answer empty and "needsTruth": true,
// so bench:all skips it until the true answers are typed in.
// Run: node scripts/add-owner-scan.mjs --from <folder> --scan <number> --to owner-live|owner-exam
// The folder must hold the scan's photos named scan<N>-<i>-source.jpg (a
// many-cards scan) or scan<N>-<i>-front.jpg / -back.jpg (a one-card scan).
// owner-live entries get split "tune"; owner-exam entries get "holdout"
// (held back: the bench shows totals only). Set folders live under
// READING_BENCH_ROOT (default /agent/reading-bench).
// Never overwrites a photo or changes an existing entry. A scan number that is
// already there is reported and nothing is written.
import { constants } from "node:fs";
import { copyFile, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FIELDS = ["sport", "year", "brand", "setName", "cardNumber", "player", "team"];
const SETS = { "owner-live": "tune", "owner-exam": "holdout" };
const PREFIX = { "owner-live": "live", "owner-exam": "exam" };
const PHOTO = /^scan(\d+)-(\d+)-(source|front|back)\.jpg$/;

function emptyAnswer() {
  return Object.fromEntries(FIELDS.map((f) => [f, null]));
}

/**
 * Adds one owner scan to a set. Returns { status: "added", files, id } or
 * { status: "already there", id }. Throws on bad input, touching nothing.
 */
export async function addOwnerScan({ root, from, scan, to }) {
  if (!SETS[to]) throw new Error(`--to must be owner-live or owner-exam, not ${to}`);
  const n = Number(scan);
  if (!Number.isInteger(n) || n < 1) throw new Error("--scan must be a whole number");
  const setDir = path.join(root, to);
  const answersPath = path.join(setDir, "answers.json");
  const data = JSON.parse(await readFile(answersPath, "utf8"));
  if (!Array.isArray(data.cards) || !Array.isArray(data.scans)) throw new Error(`${answersPath} has no cards or scans list`);

  // Photos of this scan number in the source folder, by kind.
  const names = (await readdir(path.resolve(from))).filter((f) => {
    const m = PHOTO.exec(f);
    return m && Number(m[1]) === n;
  });
  if (names.length === 0) throw new Error(`no photos named scan${n}-<i>-source.jpg, scan${n}-<i>-front.jpg or -back.jpg in ${from}`);
  const kinds = new Set(names.map((f) => PHOTO.exec(f)[3]));
  if (kinds.has("source") && kinds.size > 1) throw new Error(`scan${n}: source photos mixed with front or back photos`);
  const many = kinds.has("source");
  const byIndex = (a, b) => Number(PHOTO.exec(a)[2]) - Number(PHOTO.exec(b)[2]);
  let files;
  if (many) {
    files = names.sort(byIndex);
    if (files.some((f, i) => Number(PHOTO.exec(f)[2]) !== i)) throw new Error(`scan${n}: source photo numbers must be 0, 1, 2 ... with no gap`);
  } else {
    const fronts = names.filter((f) => PHOTO.exec(f)[3] === "front");
    const backs = names.filter((f) => PHOTO.exec(f)[3] === "back");
    if (fronts.length !== 1 || !fronts[0].includes("-0-") || backs.length > 1) throw new Error(`scan${n}: a one-card scan needs one front (index 0) and at most one back`);
    files = [fronts[0], ...backs];
  }

  const id = `${PREFIX[to]}${n}`;
  const taken = [...data.cards, ...data.scans].some((e) => e.id === id || e.id.startsWith(`${id}-`));
  let photoExists = false;
  for (const f of files) {
    try {
      await stat(path.join(setDir, f));
      photoExists = true;
    } catch {
      // not there yet
    }
  }
  if (taken || photoExists) return { status: "already there", id };

  const sourceDir = path.resolve(from);
  for (const f of files) {
    await copyFile(path.join(sourceDir, f), path.join(setDir, f), constants.COPYFILE_EXCL);
  }
  const split = SETS[to];
  if (many) {
    data.scans.push({
      id, mode: "multi", split, photos: files, photoCards: null,
      // The card count cannot be read from the photos: one empty card stands in, to be filled by hand.
      cards: [{ answer: emptyAnswer(), mayBeBlank: ["setName"] }],
      needsTruth: true,
    });
  } else {
    const entry = { id, front: files[0] };
    if (files[1]) entry.back = files[1];
    data.cards.push({ ...entry, split, answer: emptyAnswer(), mayBeBlank: ["setName"], needsTruth: true });
  }
  await writeFile(answersPath, JSON.stringify(data, null, 2) + "\n");
  return { status: "added", id, files };
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name) => {
    const i = argv.indexOf(name);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${name} needs a value`);
    return v;
  };
  const from = opt("--from");
  const scan = opt("--scan");
  const to = opt("--to");
  if (!from || !scan || !to) throw new Error("Usage: node scripts/add-owner-scan.mjs --from <folder> --scan <number> --to owner-live|owner-exam");
  const root = path.resolve(process.env.READING_BENCH_ROOT ?? "/agent/reading-bench");
  const result = await addOwnerScan({ root, from, scan, to });
  if (result.status === "already there") {
    console.log(`already there: ${result.id} in ${to}. Nothing changed.`);
  } else {
    console.log(`added ${result.id} to ${to} (${result.files.join(", ")}). Type the true answers in answers.json, then remove needsTruth.`);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
