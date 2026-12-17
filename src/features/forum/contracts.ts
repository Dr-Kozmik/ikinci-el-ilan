import { z } from 'zod';

/**
 * Forum contracts (ADR-010, docs/AUDIT-2026-12.md section 4). Pure module: importable from server and client.
 * Content is plain text only: no HTML, no auto-linking, rendered with `whitespace-pre-wrap`.
 */

export const FORUM_LIMITS = {
  titleMin: 5,
  titleMax: 140,
  topicBodyMin: 10,
  topicBodyMax: 5000,
  postBodyMin: 1,
  postBodyMax: 3000,
  searchMin: 2,
  searchMax: 80,
  /** Authors may edit within this window after creation; later edits answer 409 EDIT_WINDOW_CLOSED. */
  editWindowMinutes: 15,
  categoryNameMax: 60,
  categoryDescriptionMax: 280,
  /** Member-created categories (createCategory): stricter than the admin limits above. */
  memberCategoryNameMin: 2,
  memberCategoryNameMax: 40,
  memberCategoryDescriptionMax: 140,
  /** Active (not archived) categories per campus; createCategory answers 409 CATEGORY_LIMIT_REACHED beyond it. */
  maxActiveCategories: 60,
  pageDefault: 20,
  pageMax: 50,
  moderationReasonMin: 10,
  moderationReasonMax: 1000,
} as const;

export const FORUM_ATTACHMENT_LIMITS = {
  maxPerItem: 5,
  maxBytes: 10 * 1024 * 1024,
  requestOverheadBytes: 256 * 1024,
  tooLargeMessage: 'Ek dosya en fazla 10 MB olabilir.',
  tooManyMessage: 'Bir iletiye en fazla 5 ek yüklenebilir.',
  accept:
    '.pdf,.docx,.pptx,.xlsx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

export const FORUM_ATTACHMENT_KINDS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT', 'IMAGE'] as const;
export type ForumAttachmentKind = (typeof FORUM_ATTACHMENT_KINDS)[number];
export const FORUM_ATTACHMENT_REVISION_STATES = ['LIVE', 'PROPOSED', 'PROPOSED_DELETE'] as const;
export type ForumAttachmentRevisionState = (typeof FORUM_ATTACHMENT_REVISION_STATES)[number];

export type ForumAttachmentDTO = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  kind: ForumAttachmentKind;
  url: string;
  /** Only present for the author and campus staff. */
  revisionState?: ForumAttachmentRevisionState;
  createdAt: string;
};

export const FORUM_TOPIC_STATUSES = ['OPEN', 'LOCKED', 'HIDDEN', 'DELETED'] as const;
export type ForumTopicStatusValue = (typeof FORUM_TOPIC_STATUSES)[number];
export const FORUM_MODERATION_STATUSES = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED'] as const;
export type ForumModerationStatusValue = (typeof FORUM_MODERATION_STATUSES)[number];
export const FORUM_POST_STATUSES = ['VISIBLE', 'HIDDEN', 'DELETED'] as const;
export type ForumPostStatusValue = (typeof FORUM_POST_STATUSES)[number];

/**
 * How the viewer sees a piece of content:
 * VISIBLE  - full content
 * HIDDEN   - hidden by a moderator; non-moderators get a placeholder ("gizlendi"), the author is told why
 * DELETED  - deleted by its author; placeholder ("[silindi]")
 * BLOCKED  - written by a user the viewer has blocked (owner decision: blocked users' forum content is
 *            hidden from the blocker). Topics are left out of lists/search; a direct link and replies
 *            render a placeholder. The blocked user is NOT affected (one-way, like profile blocks).
 */
export const FORUM_CONTENT_STATES = ['VISIBLE', 'HIDDEN', 'DELETED', 'BLOCKED'] as const;
export type ForumContentState = (typeof FORUM_CONTENT_STATES)[number];

const id = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.');
const cursor = z.string().trim().min(1).max(512).regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz imleç.');
const limit = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(1).max(FORUM_LIMITS.pageMax))
  .default(FORUM_LIMITS.pageDefault);

export const forumIdSchema = id;
export const forumSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Geçersiz kategori adresi.');

/** Slugs that would be shadowed by static routes under /forum (or are reserved for them). */
export const RESERVED_CATEGORY_SLUGS = ['konu', 'yeni', 'ara', 'kategori'] as const;

/**
 * Turkish-aware fold used for duplicate detection and slugs: ı/İ/I -> i, ş -> s, ğ -> g, ü -> u, ö -> o, ç -> c,
 * lower-cased, other diacritics stripped, whitespace collapsed. "Ders Yardımı" and "ders yardimi" fold equal.
 */
export function foldForumText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Slug base for a category name: folded, `&`/other symbols dropped, hyphen separated, <= 60 chars, never reserved. */
export function slugifyForumCategoryName(name: string, maxLength = 60): string {
  const slug = foldForumText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug;
}

/** Candidate slug `n` (1 = plain, 2.. = numeric suffix). Reserved slugs are skipped by the caller via `isReservedCategorySlug`. */
export function categorySlugCandidate(base: string, attempt: number): string {
  if (attempt <= 1) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, 60 - suffix.length).replace(/-+$/g, '')}${suffix}`;
}

export function isReservedCategorySlug(slug: string): boolean {
  return (RESERVED_CATEGORY_SLUGS as readonly string[]).includes(slug);
}

const CATEGORY_NAME_CHARS = /^[\p{L}\p{N}][\p{L}\p{N} &'’-]*$/u;
const LINK_LIKE = /https?|www|@|:\/\/|\.(com|net|org|edu|tr)\b/i;
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/;

/** Member-made category name: 2-40 chars, letters/digits/space and `& - '` only, no links, mentions or control characters. */
export const forumCategoryNameSchema = z
  .string()
  .transform((value) => value.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(FORUM_LIMITS.memberCategoryNameMin, 'Kategori adı en az 2 karakter olmalı.')
      .max(FORUM_LIMITS.memberCategoryNameMax, `Kategori adı en fazla ${FORUM_LIMITS.memberCategoryNameMax} karakter olabilir.`)
      .refine((value) => !CONTROL_CHARS.test(value), 'Kategori adında geçersiz karakter var.')
      .refine((value) => !LINK_LIKE.test(value), 'Kategori adında bağlantı veya @ kullanılamaz.')
      .refine(
        (value) => CATEGORY_NAME_CHARS.test(value),
        "Kategori adında yalnızca harf, rakam, boşluk ve & - ' kullanabilirsin.",
      )
      .refine((value) => slugifyForumCategoryName(value).length >= 2, 'Kategori adı en az 2 harf veya rakam içermeli.'),
  );

export const forumCategoryDescriptionSchema = z
  .string()
  .transform((value) => value.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .max(FORUM_LIMITS.memberCategoryDescriptionMax, `Açıklama en fazla ${FORUM_LIMITS.memberCategoryDescriptionMax} karakter olabilir.`)
      .refine((value) => !CONTROL_CHARS.test(value), 'Açıklamada geçersiz karakter var.')
      .refine((value) => !LINK_LIKE.test(value), 'Açıklamada bağlantı veya @ kullanılamaz.'),
  );

const plain = (min: number, max: number, minMessage: string, maxMessage?: string) =>
  z
    .string({ error: minMessage })
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().min(min, minMessage).max(max, maxMessage ?? `En fazla ${max} karakter yazabilirsin.`));

export const forumTitleSchema = plain(
  FORUM_LIMITS.titleMin,
  FORUM_LIMITS.titleMax,
  'Başlık en az 5 karakter olmalı.',
  `Başlık en fazla ${FORUM_LIMITS.titleMax} karakter olabilir.`,
);
export const forumTopicBodySchema = plain(
  FORUM_LIMITS.topicBodyMin,
  FORUM_LIMITS.topicBodyMax,
  'Konu metni en az 10 karakter olmalı.',
  `Konu metni en fazla ${FORUM_LIMITS.topicBodyMax} karakter olabilir.`,
);
export const forumPostBodySchema = plain(
  FORUM_LIMITS.postBodyMin,
  FORUM_LIMITS.postBodyMax,
  'Yanıt boş olamaz.',
  `Yanıt en fazla ${FORUM_LIMITS.postBodyMax} karakter olabilir.`,
);
export const forumModerationReasonSchema = plain(
  FORUM_LIMITS.moderationReasonMin,
  FORUM_LIMITS.moderationReasonMax,
  'Gerekçe en az 10 karakter olmalı.',
  `Gerekçe en fazla ${FORUM_LIMITS.moderationReasonMax} karakter olabilir.`,
);

// ---- Inputs -------------------------------------------------------------------------------------

export const createTopicSchema = z.strictObject({
  categoryId: id,
  title: forumTitleSchema,
  body: forumTopicBodySchema,
});
export type CreateTopicInput = z.input<typeof createTopicSchema>;

export const updateTopicSchema = z
  .strictObject({ title: forumTitleSchema.optional(), body: forumTopicBodySchema.optional() })
  .refine((value) => value.title !== undefined || value.body !== undefined, {
    message: 'Değiştirilecek bir alan gönder.',
  });
export type UpdateTopicInput = z.input<typeof updateTopicSchema>;

export const createCategorySchema = z.strictObject({
  name: forumCategoryNameSchema,
  description: forumCategoryDescriptionSchema.optional().default(''),
});
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

export const createPostSchema = z.strictObject({ body: forumPostBodySchema });
export type CreatePostInput = z.input<typeof createPostSchema>;

export const updatePostSchema = createPostSchema;
export type UpdatePostInput = z.input<typeof updatePostSchema>;

export const FORUM_TOPIC_SORTS = ['activity', 'new'] as const;
export const listTopicsQuerySchema = z.strictObject({
  /** Category slug; omitted = all categories of the actor's campus. */
  category: forumSlugSchema.optional(),
  sort: z.enum(FORUM_TOPIC_SORTS).default('activity'),
  cursor: cursor.optional(),
  limit,
});
export type ListTopicsQueryInput = z.input<typeof listTopicsQuerySchema>;

export const listPostsQuerySchema = z.strictObject({ cursor: cursor.optional(), limit });
export type ListPostsQueryInput = z.input<typeof listPostsQuerySchema>;

/**
 * Search runs on kampus_fold(title|body) with pg_trgm (migration 20261206000100). `q` is folded
 * server-side with the same function, so ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c and İ/I are interchangeable.
 */
export const forumSearchQuerySchema = z.strictObject({
  q: z
    .string()
    .transform((value) => value.normalize('NFC').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(FORUM_LIMITS.searchMin, 'En az 2 karakter yaz.').max(FORUM_LIMITS.searchMax)),
  category: forumSlugSchema.optional(),
  cursor: cursor.optional(),
  limit,
});
export type ForumSearchQueryInput = z.input<typeof forumSearchQuerySchema>;

export const pinTopicSchema = z.strictObject({ pinned: z.boolean(), reason: forumModerationReasonSchema });
export const moderationReasonSchema = z.strictObject({ reason: forumModerationReasonSchema });
export type ModerationReasonInput = z.input<typeof moderationReasonSchema>;

/** Category management (see manageCategory in ./moderation.ts): create is ADMIN-only, update/archive/unarchive MODERATOR+. Members use createCategory. */
export const manageCategorySchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    slug: forumSlugSchema,
    name: z.string().trim().min(2).max(FORUM_LIMITS.categoryNameMax),
    description: z.string().trim().max(FORUM_LIMITS.categoryDescriptionMax).default(''),
    sortOrder: z.number().int().min(0).max(1000).default(0),
    reason: forumModerationReasonSchema,
  }),
  z.strictObject({
    action: z.literal('update'),
    id,
    name: z.string().trim().min(2).max(FORUM_LIMITS.categoryNameMax).optional(),
    description: z.string().trim().max(FORUM_LIMITS.categoryDescriptionMax).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    reason: forumModerationReasonSchema,
  }),
  z.strictObject({ action: z.literal('archive'), id, reason: forumModerationReasonSchema }),
  z.strictObject({ action: z.literal('unarchive'), id, reason: forumModerationReasonSchema }),
]);
export type ManageCategoryInput = z.input<typeof manageCategorySchema>;

// ---- DTOs (what UI and API return; never raw Prisma rows) --------------------------------------------

/** `id` is omitted for guest viewers (ADR-012): a signed-out visitor never receives user ids. */
export type ForumAuthorDTO = { id?: string; displayName: string };

export type ForumCategoryDTO = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  archived: boolean;
  /** Visible, non-deleted topics in the category (may be omitted in lists where it is not computed). */
  topicCount?: number;
};

export type ForumTopicPermissionsDTO = {
  /** Author within the 15-minute window. */
  edit: boolean;
  /** Author (soft delete). */
  delete: boolean;
  /** Topic is OPEN, or LOCKED and the viewer is MODERATOR+. */
  reply: boolean;
  /** Any member except the author. */
  report: boolean;
  /** MODERATOR+: lock/pin/hide controls are relevant. */
  moderate: boolean;
};

export type ForumTopicPendingEditDTO = {
  submissionId: string;
  revision: number;
  submittedAt: string;
  title: string;
  body: string;
  proposedAttachments?: ForumAttachmentDTO[];
  deletedAttachmentIds?: string[];
};

export type ForumTopicSummaryDTO = {
  id: string;
  category: { id: string; slug: string; name: string };
  /** null when `state` is not VISIBLE and the viewer may not see the content. */
  title: string | null;
  /** First 200 chars of the body for list cards; null together with `title`. */
  excerpt: string | null;
  state: ForumContentState;
  status: ForumTopicStatusValue;
  moderationStatus?: ForumModerationStatusValue;
  publishedAt?: string | null;
  submittedAt?: string | null;
  rejectionReason?: string | null;
  removalReason?: string | null;
  pendingEdit?: ForumTopicPendingEditDTO | null;
  pinned: boolean;
  locked: boolean;
  postCount: number;
  author: ForumAuthorDTO | null;
  createdAt: string;
  lastPostAt: string;
};

export type ForumTopicDTO = Omit<ForumTopicSummaryDTO, 'excerpt'> & {
  body: string | null;
  edited: boolean;
  editedAt: string | null;
  following: boolean;
  attachments?: ForumAttachmentDTO[];
  permissions: ForumTopicPermissionsDTO;
};

export type ForumPostPermissionsDTO = { edit: boolean; delete: boolean; report: boolean; moderate: boolean };

export type ForumPostDTO = {
  id: string;
  topicId: string;
  body: string | null;
  state: ForumContentState;
  author: ForumAuthorDTO | null;
  createdAt: string;
  edited: boolean;
  editedAt: string | null;
  attachments?: ForumAttachmentDTO[];
  permissions: ForumPostPermissionsDTO;
};

export type ForumPageDTO<T> = { items: T[]; nextCursor: string | null };
export type ForumTopicPageDTO = ForumPageDTO<ForumTopicSummaryDTO>;
export type ForumPostPageDTO = ForumPageDTO<ForumPostDTO>;

export type ForumSearchResultDTO = {
  kind: 'topic' | 'post';
  topicId: string;
  postId: string | null;
  category: { slug: string; name: string };
  topicTitle: string;
  /** ~160 chars around the match, plain text. */
  snippet: string;
  author: ForumAuthorDTO | null;
  createdAt: string;
};
export type ForumSearchPageDTO = ForumPageDTO<ForumSearchResultDTO>;

export type ForumFollowDTO = { topicId: string; following: boolean };

/** Result of every moderation action in ./moderation.ts. */
export type ForumModerationResultDTO = { id: string; status: ForumTopicStatusValue | ForumPostStatusValue | 'ARCHIVED' | 'ACTIVE' };

// ---- Pure helpers shared by service, UI and tests ---------------------------------------------------

export function isWithinEditWindow(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() <= FORUM_LIMITS.editWindowMinutes * 60_000;
}

export function topicExcerpt(body: string, max = 200): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Notification deep link for a reply, as agreed in the audit report (section 4.8). */
export function forumPostHref(topicId: string, postId?: string): string {
  return postId ? `/forum/konu/${topicId}#yanit-${postId}` : `/forum/konu/${topicId}`;
}
