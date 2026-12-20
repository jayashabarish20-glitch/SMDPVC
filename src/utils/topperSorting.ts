export interface OverallSortableTopper {
  rank: number | null;
  score: string;
  display_order?: number;
  created_at?: string;
}

const MARKS_PATTERN = /(\d+(?:\.\d+)?)/;

/**
 * Extract the leading numeric marks value from a topper score string
 * (e.g., "480/500" -> 480, "500" -> 500, "585.5/600" -> 585.5).
 */
export function parseTopperMarks(score: string | null | undefined): number | null {
  if (!score) {
    return null;
  }
  const match = MARKS_PATTERN.exec(score);
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Validate manual rank entry for SSLC/HSC Overall Toppers.
 * Accepts positive integers (1, 2, 3, 4, ...).
 */
export function parsePositiveOverallRank(rawRank: string): number | null {
  const trimmed = rawRank.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

/**
 * Compare two Overall Topper records for dense-ranking display:
 * 1. Rank ascending (1, 1, 1, 2, 3, 3, 4)
 * 2. Marks descending within the same rank
 * 3. display_order ascending (and created_at ascending) as stable tie-breakers
 */
export function compareOverallToppers<T extends OverallSortableTopper>(a: T, b: T): number {
  const rankA = a.rank ?? Number.MAX_SAFE_INTEGER;
  const rankB = b.rank ?? Number.MAX_SAFE_INTEGER;
  if (rankA !== rankB) {
    return rankA - rankB;
  }

  const marksA = parseTopperMarks(a.score);
  const marksB = parseTopperMarks(b.score);
  if (marksA !== null && marksB !== null && marksA !== marksB) {
    return marksB - marksA;
  }
  if (marksA !== null && marksB === null) {
    return -1;
  }
  if (marksA === null && marksB !== null) {
    return 1;
  }

  const orderDiff = (a.display_order ?? 0) - (b.display_order ?? 0);
  if (orderDiff !== 0) {
    return orderDiff;
  }

  if (a.created_at && b.created_at && a.created_at !== b.created_at) {
    return a.created_at < b.created_at ? -1 : 1;
  }

  return 0;
}

/**
 * Return a sorted copy of SSLC/HSC Overall Toppers without mutating the input array.
 */
export function sortOverallToppers<T extends OverallSortableTopper>(
  toppers: readonly T[],
): T[] {
  return [...toppers].sort(compareOverallToppers);
}
