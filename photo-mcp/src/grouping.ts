/**
 * Automatic grouping of the catalog: exact copies (same content hash) and
 * bursts (shots taken a few seconds apart that look alike). In each burst the
 * sharpest shot is marked as the best, so that only one per burst needs to
 * be reviewed.
 */
import { hammingDistance } from './analysis.js';
import type { GroupingRow } from './catalog.js';

/** Settings of the grouping. */
export interface GroupingOptions {
  /** Largest gap between two consecutive shots of a burst, in seconds. */
  burstSeconds: number;
  /** Largest Hamming distance between the perceptual hashes of two consecutive shots. */
  similarDistance: number;
}

/** Result of {@link computeGroups}. */
export interface GroupingResult {
  /** Map from a copy to the photo it duplicates (the one with the smallest id). */
  duplicates: Map<number, number>;
  /** Map from each member of a burst to its group id and whether it is the best shot. */
  groups: Map<number, { groupId: number; best: boolean }>;
}

/**
 * Finds the exact copies and the bursts.
 *
 * @param rows Readable photos of the catalog.
 * @param options Burst settings.
 * @returns The copies and the bursts; a burst has at least two members.
 */
export function computeGroups(rows: readonly GroupingRow[], options: GroupingOptions): GroupingResult {
  const duplicates = new Map<number, number>();
  const originals = new Map<string, number>();
  for (const row of [...rows].sort((a, b) => a.id - b.id)) {
    if (row.sha256 === null) continue;
    const original = originals.get(row.sha256);
    if (original === undefined) {
      originals.set(row.sha256, row.id);
    } else {
      duplicates.set(row.id, original);
    }
  }

  const candidates = rows
    .filter((row) => !duplicates.has(row.id) && row.takenAt !== null && row.dhash !== null)
    .map((row) => ({ ...row, time: Date.parse(row.takenAt!) }))
    .filter((row) => !Number.isNaN(row.time))
    .sort((a, b) => a.time - b.time || a.id - b.id);

  const groups = new Map<number, { groupId: number; best: boolean }>();
  let burst: typeof candidates = [];
  const closeBurst = (): void => {
    if (burst.length >= 2) {
      const groupId = Math.min(...burst.map((row) => row.id));
      const best = [...burst].sort(
        (a, b) => (b.sharpness ?? -1) - (a.sharpness ?? -1) || b.pixels - a.pixels || a.id - b.id,
      )[0]!;
      for (const row of burst) {
        groups.set(row.id, { groupId, best: row.id === best.id });
      }
    }
    burst = [];
  };

  for (const row of candidates) {
    const previous = burst.at(-1);
    const continues =
      previous !== undefined &&
      row.time - previous.time <= options.burstSeconds * 1000 &&
      hammingDistance(row.dhash!, previous.dhash!) <= options.similarDistance;
    if (!continues) {
      closeBurst();
    }
    burst.push(row);
  }
  closeBurst();

  return { duplicates, groups };
}
