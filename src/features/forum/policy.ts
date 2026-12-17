import {
  isWithinEditWindow,
  type ForumContentState,
  type ForumModerationStatusValue,
  type ForumPostPermissionsDTO,
  type ForumPostStatusValue,
  type ForumTopicPermissionsDTO,
  type ForumTopicStatusValue,
} from './contracts';

/**
 * Pure visibility and permission rules of the forum (ADR-010). No database, no server-only imports:
 * the service layer feeds rows in, the DTO mappers and tests read the answers.
 */

export type ForumViewer = {
  /** null for a signed-out guest (ADR-012): matches no author, owns nothing. */
  userId: string | null;
  /** Read-only visitor: no capabilities, no follow state, no author ids in DTOs. */
  guest?: boolean;
  moderator: boolean;
  /** Users the viewer has blocked (one-way: only the blocker is affected). */
  blockedIds: ReadonlySet<string>;
};

export type ContentVisibility = { state: ForumContentState; canSee: boolean };

/**
 * How `viewer` sees content authored by `authorId` with the given status.
 *
 * Moderators see everything with its true state (they need the text to act on reports) and are exempt from
 * the block placeholder. Everybody else gets a placeholder for HIDDEN, DELETED and BLOCKED content; the
 * author of hidden content gets the placeholder as well (the reason is sent as a notification).
 */
export function contentVisibility(
  status: ForumTopicStatusValue | ForumPostStatusValue,
  authorId: string,
  viewer: ForumViewer,
): ContentVisibility {
  const base: ForumContentState = status === 'HIDDEN' ? 'HIDDEN' : status === 'DELETED' ? 'DELETED' : 'VISIBLE';
  if (viewer.moderator) return { state: base, canSee: true };
  if (viewer.blockedIds.has(authorId) && authorId !== viewer.userId) return { state: 'BLOCKED', canSee: false };
  return { state: base, canSee: base === 'VISIBLE' };
}

export function topicPermissions(
  topic: {
    status: ForumTopicStatusValue;
    moderationStatus?: ForumModerationStatusValue;
    authorId: string;
    createdAt: Date;
  },
  viewer: ForumViewer,
  now: Date = new Date(),
): ForumTopicPermissionsDTO {
  if (viewer.guest) return { edit: false, delete: false, reply: false, report: false, moderate: false };
  const own = topic.authorId === viewer.userId;
  const open = topic.status === 'OPEN';
  const locked = topic.status === 'LOCKED';
  if (topic.moderationStatus && topic.moderationStatus !== 'APPROVED') {
    const canEditUnapproved =
      own && open && (topic.moderationStatus === 'PENDING' || topic.moderationStatus === 'REJECTED');
    return {
      edit: canEditUnapproved,
      delete: own && (open || locked),
      reply: false,
      report: false,
      moderate: viewer.moderator,
    };
  }
  return {
    edit: own && open && isWithinEditWindow(topic.createdAt, now),
    delete: own && (open || locked),
    reply: open || (locked && viewer.moderator),
    report: !own && (open || locked || viewer.moderator),
    moderate: viewer.moderator,
  };
}

export function postPermissions(
  post: { status: ForumPostStatusValue; authorId: string; createdAt: Date },
  topicStatus: ForumTopicStatusValue,
  viewer: ForumViewer,
  now: Date = new Date(),
): ForumPostPermissionsDTO {
  if (viewer.guest) return { edit: false, delete: false, report: false, moderate: false };
  const own = post.authorId === viewer.userId;
  const topicOpen = topicStatus === 'OPEN' || topicStatus === 'LOCKED';
  return {
    edit: own && post.status === 'VISIBLE' && topicStatus === 'OPEN' && isWithinEditWindow(post.createdAt, now),
    delete: own && post.status === 'VISIBLE',
    report: !own && post.status === 'VISIBLE' && (topicOpen || viewer.moderator),
    moderate: viewer.moderator,
  };
}

/** Turkish placeholder text for content the viewer may not read. */
export function placeholderText(state: ForumContentState, kind: 'topic' | 'post'): string {
  const noun = kind === 'topic' ? 'Bu konu' : 'Bu yanıt';
  switch (state) {
    case 'HIDDEN':
      return `${noun} moderatörler tarafından gizlendi.`;
    case 'DELETED':
      return '[silindi]';
    case 'BLOCKED':
      return `${noun} engellediğin bir üyeye ait olduğu için gizlendi.`;
    default:
      return '';
  }
}

const FOLD_FROM = 'İIıŞşĞğÜüÖöÇçÂâÎîÛû';
const FOLD_TO = 'iiissgguuooccaaiiuu';

/**
 * JavaScript twin of the SQL function `kampus_fold` (same character table, one output char per input char),
 * used to locate a match for the search snippet. Must stay in step with the migration.
 */
export function foldForSearch(value: string): string {
  let out = '';
  for (const char of value) {
    const index = FOLD_FROM.indexOf(char);
    if (index >= 0) {
      out += FOLD_TO[index];
      continue;
    }
    const lower = char.toLowerCase();
    out += lower.length === char.length ? lower : char;
  }
  return out;
}

/** About `size` characters of `text` around the first term that occurs in it (plain text). */
export function searchSnippet(text: string, terms: readonly string[], size = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= size) return flat;
  const folded = foldForSearch(flat);
  let at = -1;
  for (const term of terms) {
    const found = folded.indexOf(foldForSearch(term));
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  if (at < 0) at = 0;
  const start = Math.max(0, Math.min(at - Math.floor(size / 4), flat.length - size));
  const end = Math.min(flat.length, start + size);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

/** Splits a search query into folded-comparable terms (2+ chars), at most 6, de-duplicated. */
export function searchTerms(query: string): string[] {
  const seen = new Set<string>();
  for (const word of query.split(/\s+/)) {
    const term = word.trim();
    if ([...term].length >= 2) seen.add(term);
  }
  return [...seen].slice(0, 6);
}

/** Escapes `\`, `%` and `_` so a user term is matched literally by LIKE. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Heuristic used to show a non-blocking privacy reminder while writing: e-mail addresses and phone numbers.
 * It never rejects content (ADR-010: the forum rules and reports are the defence, not filtering).
 */
export function mentionsContactDetails(text: string): boolean {
  if (/[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(text)) return true;
  const digits = text.replace(/[\s().-]/g, '');
  return /(?:\+?90|0)?5\d{9}/.test(digits);
}
