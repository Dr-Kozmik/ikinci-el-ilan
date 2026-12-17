/**
 * Pure significance heuristics for edits to APPROVED content (docs/specs/MODERATION_APPROVAL.md §3-4).
 * No server-only or DB imports so unit tests and UI helpers can import it directly.
 */

export const TOPIC_SIGNIFICANT_CHAR_DIFF = 80;
export const TOPIC_SIGNIFICANT_RATIO = 0.2;

/** Normalizes text for edit comparison: NFC, Turkish lowercase, collapsed whitespace. */
export function normalizeForDiff(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('tr-TR');
}

/**
 * Exact edit distance when strictly less than `limit`, or `limit` when the distance is >= `limit`.
 * Uses banded Levenshtein (width 2 * limit + 1) so inputs up to 5000 chars execute in < 2 ms.
 */
export function boundedEditDistance(a: string, b: string, limit: number = TOPIC_SIGNIFICANT_CHAR_DIFF): number {
  if (a === b) return 0;
  if (limit <= 0) return 0;
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) >= limit) return limit;

  // Trim identical prefix and suffix first for fast common-case edits.
  let start = 0;
  const minLen = Math.min(lenA, lenB);
  while (start < minLen && a.charCodeAt(start) === b.charCodeAt(start)) {
    start += 1;
  }
  let endA = lenA;
  let endB = lenB;
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
    endA -= 1;
    endB -= 1;
  }

  const n = endA - start;
  const m = endB - start;
  if (n === 0) return Math.min(m, limit);
  if (m === 0) return Math.min(n, limit);
  if (Math.abs(n - m) >= limit) return limit;

  const INF = limit + 1;
  let prev = new Int32Array(m + 1);
  let curr = new Int32Array(m + 1);

  for (let j = 0; j <= m; j += 1) {
    prev[j] = j <= limit ? j : INF;
  }

  for (let i = 1; i <= n; i += 1) {
    const from = Math.max(1, i - limit);
    const to = Math.min(m, i + limit);

    curr[0] = i <= limit ? i : INF;
    if (from > 1) curr[from - 1] = INF;
    if (to < m) curr[to + 1] = INF;

    let rowMin = curr[0];
    const ca = a.charCodeAt(start + i - 1);

    for (let j = from; j <= to; j += 1) {
      const cost = ca === b.charCodeAt(start + j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      const val = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
      curr[j] = val > limit ? INF : val;
      if (curr[j] < rowMin) rowMin = curr[j];
    }

    if (rowMin >= limit) return limit;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[m] >= limit ? limit : prev[m];
}

export type TopicEditableFields = {
  title: string;
  body: string;
};

/**
 * Spec §4: A forum topic edit is significant when the normalized title changes, OR the normalized
 * body character difference is strictly greater than 20%, OR at least 80 characters.
 */
export function isSignificantTopicEdit(before: TopicEditableFields, after: TopicEditableFields): boolean {
  if (normalizeForDiff(before.title) !== normalizeForDiff(after.title)) {
    return true;
  }
  const a = normalizeForDiff(before.body);
  const b = normalizeForDiff(after.body);
  if (a === b) return false;

  const maxLen = Math.max(a.length, b.length);
  const dist = boundedEditDistance(a, b, TOPIC_SIGNIFICANT_CHAR_DIFF);
  if (dist >= TOPIC_SIGNIFICANT_CHAR_DIFF) return true;
  return maxLen > 0 && dist / maxLen > TOPIC_SIGNIFICANT_RATIO;
}

export type ListingSignificantFields = {
  title: string;
  description: string;
  category: string;
  materialType?: string;
  condition: string | null;
  courseId: string | null;
};

/**
 * Spec §3 & Redesign §4: Significant listing fields are title, description, category, materialType,
 * courseId, condition (plus any image or digital file change).
 * Non-significant fields (e.g., handover note) apply directly without re-moderation.
 */
export function isSignificantListingEdit(
  before: ListingSignificantFields,
  after: ListingSignificantFields,
): boolean {
  return (
    before.title !== after.title ||
    before.description !== after.description ||
    before.category !== after.category ||
    (before.materialType ?? 'PHYSICAL') !== (after.materialType ?? 'PHYSICAL') ||
    before.condition !== after.condition ||
    before.courseId !== after.courseId
  );
}
