import { z } from 'zod';

/**
 * Report contracts shared by the report API (C), the admin queue (C) and the forum report button (B).
 * Pure module: safe to import from server and client code.
 */

export const REPORT_TARGET_TYPES = ['LISTING', 'CONVERSATION', 'USER', 'FORUM_TOPIC', 'FORUM_POST'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const;
export type ReportStatusValue = (typeof REPORT_STATUSES)[number];

/** Statuses that still need work. A reporter may have only one report per target in these states. */
export const ACTIVE_REPORT_STATUSES = ['OPEN', 'IN_REVIEW'] as const satisfies readonly ReportStatusValue[];
export const TERMINAL_REPORT_STATUSES = ['RESOLVED', 'DISMISSED'] as const satisfies readonly ReportStatusValue[];

export const REPORT_REASON_MIN = 10;
export const REPORT_REASON_MAX = 1000;

const targetId = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.');

/** Column on `Report` that carries each target type (exactly one is set; enforced by a DB CHECK). */
export const REPORT_TARGET_COLUMN = {
  LISTING: 'listingId',
  CONVERSATION: 'conversationId',
  USER: 'targetUserId',
  FORUM_TOPIC: 'topicId',
  FORUM_POST: 'postId',
} as const satisfies Record<ReportTargetType, string>;

/**
 * Body of `POST /api/reports`. Exactly one target id must be present. Existing clients that send
 * `{ listingId | conversationId, reason }` stay valid.
 */
export const createReportSchema = z
  .object({
    listingId: targetId.optional(),
    conversationId: targetId.optional(),
    targetUserId: targetId.optional(),
    topicId: targetId.optional(),
    postId: targetId.optional(),
    reason: z.string().trim().min(REPORT_REASON_MIN, 'En az 10 karakter yaz.').max(REPORT_REASON_MAX),
  })
  .refine(
    (value) =>
      [value.listingId, value.conversationId, value.targetUserId, value.topicId, value.postId].filter(Boolean)
        .length === 1,
    { message: 'Tek bir içerik seç.', path: ['listingId'] },
  );
export type CreateReportInput = z.input<typeof createReportSchema>;
export type CreateReportData = z.output<typeof createReportSchema>;

type TargetColumns = {
  listingId?: string | null;
  conversationId?: string | null;
  targetUserId?: string | null;
  topicId?: string | null;
  postId?: string | null;
};

/** Derives the single target of a report row (or parsed input). Returns null if none/ambiguous. */
export function reportTargetOf(row: TargetColumns): { type: ReportTargetType; id: string } | null {
  const hits = (Object.keys(REPORT_TARGET_COLUMN) as ReportTargetType[]).flatMap((type) => {
    const id = row[REPORT_TARGET_COLUMN[type]];
    return id ? [{ type, id }] : [];
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Report workflow. Terminal statuses never reopen; a closed report is answered with 409 REPORT_CLOSED. */
export const REPORT_TRANSITIONS: Readonly<Record<ReportStatusValue, readonly ReportStatusValue[]>> = {
  OPEN: ['IN_REVIEW', 'RESOLVED', 'DISMISSED'],
  IN_REVIEW: ['OPEN', 'RESOLVED', 'DISMISSED'],
  RESOLVED: [],
  DISMISSED: [],
};

export function canTransitionReport(from: ReportStatusValue, to: ReportStatusValue): boolean {
  return REPORT_TRANSITIONS[from].includes(to);
}

export function isTerminalReportStatus(status: ReportStatusValue): boolean {
  return REPORT_TRANSITIONS[status].length === 0;
}

/** Actions a moderator may take on a report. Each one is audited (ModerationAction + AuditLog). */
export const REPORT_REVIEW_ACTIONS = [
  'START_REVIEW',
  'RESOLVE_REPORT',
  'DISMISS_REPORT',
  'HIDE_LISTING',
  'VIEW_CONVERSATION',
  'HIDE_TOPIC',
  'HIDE_POST',
  'WARN_USER',
] as const;
export type ReportReviewAction = (typeof REPORT_REVIEW_ACTIONS)[number];

export const REPORT_ACTIONS_BY_TARGET: Readonly<Record<ReportTargetType, readonly ReportReviewAction[]>> = {
  LISTING: ['START_REVIEW', 'RESOLVE_REPORT', 'DISMISS_REPORT', 'HIDE_LISTING', 'WARN_USER'],
  CONVERSATION: ['START_REVIEW', 'RESOLVE_REPORT', 'DISMISS_REPORT', 'VIEW_CONVERSATION', 'WARN_USER'],
  USER: ['START_REVIEW', 'RESOLVE_REPORT', 'DISMISS_REPORT', 'WARN_USER'],
  FORUM_TOPIC: ['START_REVIEW', 'RESOLVE_REPORT', 'DISMISS_REPORT', 'HIDE_TOPIC', 'WARN_USER'],
  FORUM_POST: ['START_REVIEW', 'RESOLVE_REPORT', 'DISMISS_REPORT', 'HIDE_POST', 'WARN_USER'],
};

export const reviewReportSchema = z.strictObject({
  action: z.enum(REPORT_REVIEW_ACTIONS),
  reason: z.string().trim().min(REPORT_REASON_MIN, 'En az 10 karakter yaz.').max(REPORT_REASON_MAX),
});
export type ReviewReportInput = z.input<typeof reviewReportSchema>;

/** Status a report moves to after a review action (null = status unchanged, e.g. VIEW_CONVERSATION). */
export function statusAfterAction(action: ReportReviewAction): ReportStatusValue | null {
  switch (action) {
    case 'START_REVIEW':
      return 'IN_REVIEW';
    case 'DISMISS_REPORT':
      return 'DISMISSED';
    case 'VIEW_CONVERSATION':
      return null;
    default:
      return 'RESOLVED';
  }
}

/** Turkish labels for the admin UI; never render the raw enum. */
export const REPORT_STATUS_LABEL: Readonly<Record<ReportStatusValue, string>> = {
  OPEN: 'Açık',
  IN_REVIEW: 'İnceleniyor',
  RESOLVED: 'Çözüldü',
  DISMISSED: 'Reddedildi',
};

export const REPORT_TARGET_LABEL: Readonly<Record<ReportTargetType, string>> = {
  LISTING: 'İlan',
  CONVERSATION: 'Sohbet',
  USER: 'Kullanıcı',
  FORUM_TOPIC: 'Forum konusu',
  FORUM_POST: 'Forum yanıtı',
};
