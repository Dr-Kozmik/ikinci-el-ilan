import { z } from 'zod';
import {
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  type ReportStatusValue,
  type ReportTargetType,
} from '@/features/moderation/contracts';
import type { ContentModerationStatusValue } from './moderation-contracts';

/**
 * Admin panel contracts (Paket C implements, Paket D consumes the deletion-request parts).
 * Role matrix: docs/AUDIT-2026-12.md section 3.3 / ADR-011. Pure module: importable from server and client.
 */

export const USER_ROLES = ['USER', 'MODERATOR', 'ADMIN'] as const;
export type UserRoleValue = (typeof USER_ROLES)[number];

const id = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.');
const cursor = z.string().trim().min(1).max(512).regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz imleç.');
const limit = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(1).max(100))
  .default(25);
const reason = z.string().trim().min(10, 'Gerekçe en az 10 karakter olmalı.').max(1000);
const search = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(z.string().max(80))
  .optional()
  .transform((value) => value || undefined);
const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')]);

export type AdminPageDTO<T> = { items: T[]; nextCursor: string | null };

// ---- Report queue -------------------------------------------------------------------------------

/** `ACTIVE` = OPEN + IN_REVIEW (the default queue). */
export const REPORT_QUEUE_STATUS_FILTERS = ['ACTIVE', ...REPORT_STATUSES] as const;

export const listAdminReportsQuerySchema = z.strictObject({
  status: z.enum(REPORT_QUEUE_STATUS_FILTERS).default('ACTIVE'),
  targetType: z.enum(REPORT_TARGET_TYPES).optional(),
  assignee: z.enum(['me', 'unassigned']).optional(),
  cursor: cursor.optional(),
  limit,
});
export type ListAdminReportsQueryInput = z.input<typeof listAdminReportsQuerySchema>;

export type AdminPersonDTO = { id: string; displayName: string };

export type AdminReportDTO = {
  id: string;
  status: ReportStatusValue;
  targetType: ReportTargetType;
  /** Short label of the target: listing/topic title, post excerpt, user display name. Null if it was removed. */
  targetLabel: string | null;
  targetId: string;
  /** In-app link a moderator can open, e.g. /ilan/<id>, /forum/konu/<id>. Null for conversations. */
  targetHref: string | null;
  reason: string;
  reporter: AdminPersonDTO;
  assignee: AdminPersonDTO | null;
  /** Other active reports of any reporter on the same target. */
  duplicateCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminReportPageDTO = AdminPageDTO<AdminReportDTO>;

export const assignReportSchema = z.strictObject({ assignToMe: z.boolean() });

// ---- Users --------------------------------------------------------------------------------------

export const listAdminUsersQuerySchema = z.strictObject({
  q: search,
  role: z.enum(USER_ROLES).optional(),
  banned: bool.optional(),
  cursor: cursor.optional(),
  limit,
});
export type ListAdminUsersQueryInput = z.input<typeof listAdminUsersQuerySchema>;

export type AdminUserDTO = {
  id: string;
  email: string;
  displayName: string;
  role: UserRoleValue;
  banned: boolean;
  /** null + banned = permanent ban. */
  bannedUntil: string | null;
  bannedReason: string | null;
  createdAt: string;
  counts: { listings: number; forumTopics: number; forumPosts: number; activeReportsAgainst: number };
};
export type AdminUserPageDTO = AdminPageDTO<AdminUserDTO>;

export const MODERATOR_MAX_BAN_DAYS = 7;
export const ADMIN_MAX_BAN_DAYS = 365;

/** `durationDays: null` = permanent (ADMIN only). */
export const banUserSchema = z.strictObject({
  reason,
  durationDays: z.number().int().min(1).max(ADMIN_MAX_BAN_DAYS).nullable(),
});
export type BanUserInput = z.input<typeof banUserSchema>;

/** Role matrix rule: MODERATOR bans for at most 7 days, ADMIN also permanently. */
export function canBanForDuration(role: UserRoleValue, durationDays: number | null): boolean {
  if (role === 'ADMIN') return true;
  if (role === 'MODERATOR') return durationDays !== null && durationDays <= MODERATOR_MAX_BAN_DAYS;
  return false;
}

/** Who a given role may ban or unban: nobody above or equal to themselves, never themselves. */
export function canActOnUser(
  actor: { id: string; role: UserRoleValue },
  target: { id: string; role: UserRoleValue },
): boolean {
  if (actor.id === target.id) return false;
  const rank: Record<UserRoleValue, number> = { USER: 0, MODERATOR: 1, ADMIN: 2 };
  return rank[actor.role] > rank[target.role];
}

export const unbanUserSchema = z.strictObject({ reason });
export const warnUserSchema = z.strictObject({
  message: z.string().trim().min(10, 'Mesaj en az 10 karakter olmalı.').max(500),
  reason: reason.optional(),
});
/** ADMIN only. Server also forbids changing own role and demoting the last ADMIN. */
export const changeRoleSchema = z.strictObject({ role: z.enum(USER_ROLES), reason });
export type ChangeRoleInput = z.input<typeof changeRoleSchema>;

// ---- Listings -----------------------------------------------------------------------------------

export const ADMIN_LISTING_STATUSES = ['ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN', 'DRAFT', 'DELETED'] as const;
export const listAdminListingsQuerySchema = z.strictObject({
  q: search,
  status: z.enum(ADMIN_LISTING_STATUSES).optional(),
  cursor: cursor.optional(),
  limit,
});
export type ListAdminListingsQueryInput = z.input<typeof listAdminListingsQuerySchema>;

export type AdminListingDTO = {
  id: string;
  title: string;
  status: (typeof ADMIN_LISTING_STATUSES)[number];
  moderationStatus: ContentModerationStatusValue;
  seller: AdminPersonDTO;
  createdAt: string;
  activeReportCount: number;
};
export type AdminListingPageDTO = AdminPageDTO<AdminListingDTO>;

export const moderateListingSchema = z.strictObject({ action: z.enum(['HIDE', 'RESTORE']), reason });
export type ModerateListingInput = z.input<typeof moderateListingSchema>;

// ---- Photo moderation (ADR-013) -------------------------------------------------------------------

export const reviewImageSchema = z.strictObject({
  decision: z.enum(['APPROVE', 'REJECT']),
  /** Required when rejecting; the owner sees it in the notification. */
  reason: z.string().trim().max(1000).optional(),
});
export type ReviewImageInput = z.input<typeof reviewImageSchema>;

export const listPendingImagesQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});
export type ListPendingImagesQueryInput = z.input<typeof listPendingImagesQuerySchema>;

export type PendingImageDTO = {
  id: string;
  imageUrl: string;
  listing: { id: string; title: string };
  uploader: { id: string; displayName: string };
  createdAt: string;
};
export type PendingImagePageDTO = { items: PendingImageDTO[]; nextCursor: string | null };

// ---- Audit log ----------------------------------------------------------------------------------

export const listAuditLogQuerySchema = z.strictObject({
  action: z.string().trim().min(1).max(60).optional(),
  targetType: z.string().trim().min(1).max(40).optional(),
  actorId: id.optional(),
  targetId: id.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  cursor: cursor.optional(),
  limit,
});
export type ListAuditLogQueryInput = z.input<typeof listAuditLogQuerySchema>;

export type AuditLogDTO = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  actor: AdminPersonDTO | null;
  meta: Record<string, unknown>;
  createdAt: string;
};
export type AuditLogPageDTO = AdminPageDTO<AuditLogDTO>;

// ---- Stats (real counts only; zero on an empty database) -----------------------------------------

export type AdminStatsDTO = {
  members: number;
  activeListings: number;
  pendingListings: number;
  pendingTopics: number;
  last7Days: { newListings: number; messages: number; offers: number; forumTopics: number; forumPosts: number };
  last30Days: { approved: number; rejected: number };
  openReports: number;
  inReviewReports: number;
  openReportsByTarget: {
    listing: number;
    forumTopic: number;
    forumPost: number;
    conversation: number;
    user: number;
  };
  openDeletionRequests: number;
  forumTopics: number;
  forumPosts: number;
  generatedAt: string;
};

// ---- Account deletion / privacy requests (F-20: D creates, C lists and resolves) ---------------------

export const ACCOUNT_DELETION_STATUSES = ['OPEN', 'DONE', 'REJECTED'] as const;
export type AccountDeletionStatusValue = (typeof ACCOUNT_DELETION_STATUSES)[number];

/** Body of the member-facing request (`POST /api/me/deletion-request`). */
export const createDeletionRequestSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => value || undefined),
});
export type CreateDeletionRequestInput = z.input<typeof createDeletionRequestSchema>;

export type AccountDeletionRequestDTO = {
  id: string;
  status: AccountDeletionStatusValue;
  reason: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type AdminDeletionRequestDTO = AccountDeletionRequestDTO & {
  user: { id: string; email: string; displayName: string };
  resolvedBy: AdminPersonDTO | null;
};

export const listDeletionRequestsQuerySchema = z.strictObject({
  status: z.enum(ACCOUNT_DELETION_STATUSES).default('OPEN'),
  cursor: cursor.optional(),
  limit,
});
export type ListDeletionRequestsQueryInput = z.input<typeof listDeletionRequestsQuerySchema>;
export type AdminDeletionRequestPageDTO = AdminPageDTO<AdminDeletionRequestDTO>;

export const resolveDeletionRequestSchema = z.strictObject({
  decision: z.enum(['DONE', 'REJECTED']),
  note: reason,
});
export type ResolveDeletionRequestInput = z.input<typeof resolveDeletionRequestSchema>;
