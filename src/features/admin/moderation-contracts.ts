import { z } from 'zod';
import type {
  ListingCategoryValue,
  ListingFileKindValue,
  ListingMaterialTypeValue,
} from '@/features/listings/categories';
import type { ForumTopicSnapshot, ListingSnapshot } from '@/features/moderation/snapshots';
import type { AdminPageDTO, AdminPersonDTO } from './contracts';

/**
 * Pure contracts & DTOs for mandatory content moderation (Spec §5, ADR-017).
 * Importable from both server and client modules.
 */

export const CONTENT_MODERATION_STATUSES = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED'] as const;
export type ContentModerationStatusValue = (typeof CONTENT_MODERATION_STATUSES)[number];

export const MODERATION_TARGETS = ['LISTING', 'FORUM_TOPIC'] as const;
export type ModerationTargetValue = (typeof MODERATION_TARGETS)[number];

export const SUBMISSION_KINDS = ['INITIAL', 'EDIT'] as const;
export type SubmissionKindValue = (typeof SUBMISSION_KINDS)[number];

export const SUBMISSION_DECISIONS = ['PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'WITHDRAWN'] as const;
export type SubmissionDecisionValue = (typeof SUBMISSION_DECISIONS)[number];

export const MODERATION_QUEUE_DECISIONS = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ModerationQueueDecisionValue = (typeof MODERATION_QUEUE_DECISIONS)[number];

export const MODERATION_QUEUE_SORTS = ['oldest', 'newest'] as const;
export type ModerationQueueSortValue = (typeof MODERATION_QUEUE_SORTS)[number];

export const REMOVE_CONTENT_TARGETS = ['LISTING', 'FORUM_TOPIC', 'FORUM_POST'] as const;
export type RemoveContentTargetValue = (typeof REMOVE_CONTENT_TARGETS)[number];

export const LISTING_IMAGE_REVISION_STATES = ['LIVE', 'PROPOSED', 'PROPOSED_DELETE'] as const;
export type ListingImageRevisionStateValue = (typeof LISTING_IMAGE_REVISION_STATES)[number];

export const submissionIdSchema = z
  .string()
  .trim()
  .min(1, 'Geçersiz kimlik.')
  .max(128, 'Geçersiz kimlik.')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.');

const optionalIdFilter = z
  .string()
  .trim()
  .max(128)
  .optional()
  .transform((value) => value || undefined)
  .pipe(z.string().regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.').optional());

const optionalCursorFilter = z
  .string()
  .trim()
  .max(512)
  .optional()
  .transform((value) => value || undefined)
  .pipe(z.string().regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz imleç.').optional());

const optionalSearchFilter = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(z.string().max(80))
  .optional()
  .transform((value) => value || undefined);

const queueLimit = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(1).max(100))
  .default(25);

const moderationReason = z
  .string()
  .trim()
  .min(10, 'Gerekçe en az 10 karakter olmalı.')
  .max(500, 'Gerekçe en fazla 500 karakter olabilir.');

export const listModerationQueueQuerySchema = z.strictObject({
  target: z.enum(MODERATION_TARGETS).optional(),
  decision: z.enum(MODERATION_QUEUE_DECISIONS).default('PENDING'),
  q: optionalSearchFilter,
  categoryId: optionalIdFilter,
  departmentId: optionalIdFilter,
  sort: z.enum(MODERATION_QUEUE_SORTS).default('oldest'),
  cursor: optionalCursorFilter,
  limit: queueLimit,
});
export type ListModerationQueueQueryInput = z.input<typeof listModerationQueueQuerySchema>;

export const approveSubmissionSchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
});
export type ApproveSubmissionInput = z.input<typeof approveSubmissionSchema>;

export const rejectSubmissionSchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
  reason: moderationReason,
  internalNote: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => value || undefined),
});
export type RejectSubmissionInput = z.input<typeof rejectSubmissionSchema>;

export const removeContentSchema = z.strictObject({
  target: z.enum(REMOVE_CONTENT_TARGETS),
  id: submissionIdSchema,
  reason: moderationReason,
});
export type RemoveContentInput = z.input<typeof removeContentSchema>;

// ---- DTOs ---------------------------------------------------------------------------------------

export type ModerationQueueItemDTO = {
  id: string;
  target: ModerationTargetValue;
  kind: SubmissionKindValue;
  decision: SubmissionDecisionValue;
  revision: number;
  targetId: string;
  title: string;
  author: {
    id: string;
    displayName: string;
    emailVerified: boolean;
  };
  submittedAt: string;
  waitingMs: number;
  decidedAt: string | null;
  decidedBy: AdminPersonDTO | null;
  reason: string | null;
  thumbnailUrl: string | null;
};

export type ModerationQueuePageDTO = AdminPageDTO<ModerationQueueItemDTO>;

export type ModerationSubmissionDiffFieldDTO = {
  field: string;
  label: string;
  before: string | null;
  after: string | null;
};

export type ModerationSubmissionImageDTO = {
  id: string;
  imageUrl: string;
  order: number;
  moderationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  revisionState: ListingImageRevisionStateValue;
};

export type ModerationSubmissionFileDTO = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  fileKind: ListingFileKindValue;
  downloadUrl: string;
  revisionState: ListingImageRevisionStateValue;
};

export type ModerationSubmissionHistoryItemDTO = {
  id: string;
  kind: SubmissionKindValue;
  revision: number;
  decision: SubmissionDecisionValue;
  reason: string | null;
  internalNote: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: AdminPersonDTO | null;
};

export type ModerationSubmissionTargetListingDTO = {
  target: 'LISTING';
  id: string;
  title: string;
  description: string;
  category: ListingCategoryValue;
  materialType: ListingMaterialTypeValue;
  condition: 'LIKE_NEW' | 'GOOD' | 'FAIR' | null;
  rightsConfirmedAt: string | null;
  courseId: string | null;
  courseCode: string | null;
  courseName: string | null;
  departmentName: string | null;
  priceMode: 'FIXED' | 'NEGOTIABLE' | 'FREE' | 'SWAP';
  status: string;
  moderationStatus: ContentModerationStatusValue;
  publishedAt: string | null;
  submittedAt: string | null;
  rejectionReason: string | null;
  removalReason: string | null;
};

export type ModerationSubmissionTargetTopicDTO = {
  target: 'FORUM_TOPIC';
  id: string;
  title: string;
  body: string;
  categoryId: string;
  categoryName: string;
  status: string;
  moderationStatus: ContentModerationStatusValue;
  publishedAt: string | null;
  submittedAt: string | null;
  rejectionReason: string | null;
  removalReason: string | null;
};

export type ModerationSubmissionTargetCurrentDTO =
  | ModerationSubmissionTargetListingDTO
  | ModerationSubmissionTargetTopicDTO;

export type ModerationSubmissionDetailDTO = {
  submission: {
    id: string;
    target: ModerationTargetValue;
    kind: SubmissionKindValue;
    decision: SubmissionDecisionValue;
    revision: number;
    targetId: string;
    snapshot: ListingSnapshot | ForumTopicSnapshot | Record<string, unknown>;
    reason: string | null;
    internalNote: string | null;
    submittedAt: string;
    decidedAt: string | null;
    decidedBy: AdminPersonDTO | null;
  };
  author: {
    id: string;
    displayName: string;
    emailVerified: boolean;
    emailVerifiedAt: string | null;
    departmentName: string | null;
  };
  targetCurrent: ModerationSubmissionTargetCurrentDTO | null;
  diff: ModerationSubmissionDiffFieldDTO[];
  images: ModerationSubmissionImageDTO[];
  files: ModerationSubmissionFileDTO[];
  history: ModerationSubmissionHistoryItemDTO[];
};

export type ModerationDecisionResultDTO = {
  ok: true;
  submissionId: string;
  decision: 'APPROVED' | 'REJECTED';
  target: ModerationTargetValue;
  targetId: string;
  kind: SubmissionKindValue;
  publishedAt?: string | null;
  reason?: string | null;
};

export type RemoveContentResultDTO = {
  ok: true;
  target: RemoveContentTargetValue;
  id: string;
  status: string;
  moderationStatus?: ContentModerationStatusValue;
  reason: string;
};
