import { recognitionMode } from "@/lib/env";
import { FreeRecognizer } from "@/lib/free/recognizer";
import { getCatalog } from "@/lib/catalog/provider";
import { SampleRecognizer } from "./sample";
import type { Recognizer } from "./types";

/** The recognizer to use right now. Free reading unless set otherwise. */
export function getRecognizer(): Recognizer {
  const mode = recognitionMode();
  if (mode === "sample") return new SampleRecognizer();
  // Free reading looks each card up in the catalog afterwards (switched off on Connections: no calls).
  return new FreeRecognizer({ catalog: getCatalog() });
}
