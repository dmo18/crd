/**
 * Entries whose truth is not written yet ("needsTruth": true, added by
 * scripts/add-owner-scan.mjs) are not scored: the bench skips them and
 * says how many it skipped, so a new owner scan never counts as a failure
 * before its answers are typed in.
 */
export type MaybeNeedsTruth = { id: string; needsTruth?: boolean };

export function skipNeedsTruth<T extends MaybeNeedsTruth>(entries: T[]): { kept: T[]; skipped: number } {
  const kept = entries.filter((e) => e.needsTruth !== true);
  return { kept, skipped: entries.length - kept.length };
}
