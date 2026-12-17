import 'server-only';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { db, lockForumTopic } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { writeAudit } from '@/lib/audit';
import { appendUserEvents } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';
import { prepareStaffModerationNotifications } from '@/features/moderation/notifications';
import { isSignificantTopicEdit } from '@/features/moderation/significance';
import { buildForumTopicSnapshot, parseForumTopicSnapshot } from '@/features/moderation/snapshots';
import { forumViewer, publicForumTopicWhere, visibleTopicWhere } from './access';
import {
  FORUM_LIMITS,
  categorySlugCandidate,
  createCategorySchema,
  createPostSchema,
  createTopicSchema,
  forumIdSchema,
  foldForumText,
  forumSlugSchema,
  isReservedCategorySlug,
  listPostsQuerySchema,
  slugifyForumCategoryName,
  listTopicsQuerySchema,
  updatePostSchema,
  updateTopicSchema,
  type CreateCategoryInput,
  type CreatePostInput,
  type CreateTopicInput,
  type ForumCategoryDTO,
  type ForumFollowDTO,
  type ForumPostDTO,
  type ForumPostPageDTO,
  type ForumTopicDTO,
  type ForumTopicPageDTO,
  type ForumTopicSummaryDTO,
  type ListPostsQueryInput,
  type ListTopicsQueryInput,
  type UpdatePostInput,
  type UpdateTopicInput,
} from './contracts';
import { cursorDate, cursorId, decodeCursor, encodeCursor } from './cursor';
import {
  categorySelect,
  postSelect,
  toCategoryDTO,
  toPostDTO,
  toTopicDTO,
  toTopicSummary,
  topicSelect,
} from './dto';
import { notifyReply } from './notifications';

/**
 * Forum use cases (ADR-010). Every function takes the verified `Actor`, scopes by `actor.universityId`
 * and answers plain DTOs. Rate limits are charged after input validation and before any write.
 */

const READABLE = ['OPEN', 'LOCKED'] as const;

function notFound(what: 'topic' | 'post' | 'category'): AppError {
  const text = { topic: 'Konu bulunamadı.', post: 'Yanıt bulunamadı.', category: 'Kategori bulunamadı.' }[what];
  return new AppError('NOT_FOUND', text, 404);
}

// ---- Categories ----------------------------------------------------------------------------------

export async function listCategories(actor: Viewer): Promise<{ items: ForumCategoryDTO[] }> {
  const [rows, counts] = await Promise.all([
    db.forumCategory.findMany({
      where: { universityId: actor.universityId, archivedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: categorySelect,
    }),
    db.forumTopic.groupBy({
      by: ['categoryId'],
      where: publicForumTopicWhere(actor.universityId),
      _count: { _all: true },
    }),
  ]);
  const byCategory = new Map(counts.map((row) => [row.categoryId, row._count._all]));
  return { items: rows.map((row) => toCategoryDTO(row, byCategory.get(row.id) ?? 0)) };
}

/** Category by slug (archived ones stay readable by direct link). */
export async function getCategoryBySlug(actor: Viewer, slug: string): Promise<ForumCategoryDTO> {
  const parsed = forumSlugSchema.safeParse(slug);
  if (!parsed.success) throw notFound('category');
  const row = await db.forumCategory.findUnique({
    where: { universityId_slug: { universityId: actor.universityId, slug: parsed.data } },
    select: categorySelect,
  });
  if (!row) throw notFound('category');
  return toCategoryDTO(row);
}

type CategoryClient = Pick<Prisma.TransactionClient, 'forumCategory'>;

/** Duplicate (by folded name, archived ones included) and active-count checks shared by the pre-check and the transaction. */
async function assertCategoryAvailable(client: CategoryClient, universityId: string, name: string) {
  const rows = await client.forumCategory.findMany({
    where: { universityId },
    select: { name: true, slug: true, archivedAt: true },
  });
  const folded = foldForumText(name);
  const same = rows.find((row) => foldForumText(row.name) === folded);
  if (same) {
    throw new AppError(
      'CATEGORY_EXISTS',
      same.archivedAt
        ? `“${same.name}” kategorisi zaten var ama arşivlenmiş. Yöneticilere ulaşabilirsin.`
        : `“${same.name}” kategorisi zaten var. Konu açarken onu seçebilirsin.`,
      409,
    );
  }
  if (rows.filter((row) => row.archivedAt === null).length >= FORUM_LIMITS.maxActiveCategories) {
    throw new AppError(
      'CATEGORY_LIMIT_REACHED',
      `Kampüste en fazla ${FORUM_LIMITS.maxActiveCategories} aktif kategori olabilir. Mevcut bir kategoriyi kullan.`,
      409,
    );
  }
  return new Set(rows.map((row) => row.slug));
}

/**
 * A verified member adds a category (docs/decisions/010-forum.md, "Member-created categories"). The slug is generated
 * server-side (Turkish fold, never reserved, numeric suffix on collision). Limits: 3 per user per 24 h, 60 active
 * categories per campus, no duplicate by folded name. Appended after the last category; audit CREATE_CATEGORY.
 */
export async function createCategory(actor: Actor, rawInput: CreateCategoryInput): Promise<ForumCategoryDTO> {
  const input = createCategorySchema.parse(rawInput);
  // Cheap read-only checks first so a duplicate or a full campus does not use up the member's daily quota.
  await assertCategoryAvailable(db, actor.universityId, input.name);
  await enforceRateLimit(RATE_LIMITS.forumCategoryCreate, actor.userId);
  const base = slugifyForumCategoryName(input.name, 50);
  try {
    return await db.$transaction(async (tx) => {
      // One creator at a time per campus keeps the duplicate, cap and slug checks race free.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`forum-category:${actor.universityId}`}))`;
      const taken = await assertCategoryAvailable(tx, actor.universityId, input.name);
      let slug = base;
      for (let attempt = 1; ; attempt += 1) {
        slug = categorySlugCandidate(base, attempt);
        if (!taken.has(slug) && !isReservedCategorySlug(slug)) break;
        if (attempt > 200) throw new AppError('SLUG_TAKEN', 'Kategori adresi üretilemedi. Başka bir ad dene.', 409);
      }
      const last = await tx.forumCategory.aggregate({ where: { universityId: actor.universityId }, _max: { sortOrder: true } });
      const row = await tx.forumCategory.create({
        data: {
          universityId: actor.universityId,
          slug,
          name: input.name,
          description: input.description,
          sortOrder: (last._max.sortOrder ?? 0) + 1,
        },
        select: categorySelect,
      });
      await writeAudit(tx, {
        universityId: actor.universityId,
        actorId: actor.userId,
        action: 'CREATE_CATEGORY',
        targetType: 'FORUM_CATEGORY',
        targetId: row.id,
        meta: { slug: row.slug, name: row.name },
      });
      return toCategoryDTO(row, 0);
    });
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 'P2002') {
      throw new AppError('SLUG_TAKEN', 'Bu kategori adresi az önce alındı. Tekrar dene.', 409);
    }
    throw error;
  }
}

// ---- Topics --------------------------------------------------------------------------------------

const activityCursor = z.object({ pinned: z.boolean(), at: cursorDate, id: cursorId });
const newestCursor = z.object({ at: cursorDate, id: cursorId });

export async function listTopics(actor: Viewer, rawInput: ListTopicsQueryInput = {}): Promise<ForumTopicPageDTO> {
  const input = listTopicsQuerySchema.parse(rawInput);
  const viewer = await forumViewer(actor);

  const and: Prisma.ForumTopicWhereInput[] = [visibleTopicWhere(actor, viewer)];
  if (input.category) {
    const category = await db.forumCategory.findUnique({
      where: { universityId_slug: { universityId: actor.universityId, slug: input.category } },
      select: { id: true },
    });
    if (!category) throw notFound('category');
    and.push({ categoryId: category.id });
  }

  let orderBy: Prisma.ForumTopicOrderByWithRelationInput[];
  if (input.sort === 'new') {
    orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
    const boundary = decodeCursor('forum-topics-new', input.cursor, newestCursor);
    if (boundary) {
      const at = new Date(boundary.at);
      and.push({ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: boundary.id } }] });
    }
  } else {
    orderBy = [{ pinned: 'desc' }, { lastPostAt: 'desc' }, { id: 'desc' }];
    const boundary = decodeCursor('forum-topics-activity', input.cursor, activityCursor);
    if (boundary) {
      const at = new Date(boundary.at);
      and.push({
        OR: [
          ...(boundary.pinned ? [{ pinned: false }] : []),
          { pinned: boundary.pinned, lastPostAt: { lt: at } },
          { pinned: boundary.pinned, lastPostAt: at, id: { lt: boundary.id } },
        ],
      });
    }
  }

  const rows = await db.forumTopic.findMany({
    where: { AND: and },
    orderBy,
    take: input.limit + 1,
    select: topicSelect,
  });
  const page = rows.slice(0, input.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > input.limit && last
      ? input.sort === 'new'
        ? encodeCursor('forum-topics-new', { at: last.createdAt.toISOString(), id: last.id })
        : encodeCursor('forum-topics-activity', { pinned: last.pinned, at: last.lastPostAt.toISOString(), id: last.id })
      : null;
  return { items: page.map((row) => toTopicSummary(row, viewer)), nextCursor };
}

async function loadTopicRow(actor: Viewer, topicId: string) {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const row = await db.forumTopic.findFirst({
    where: { id: id.data, universityId: actor.universityId },
    select: topicSelect,
  });
  if (!row) throw notFound('topic');
  return row;
}

async function nextTopicSubmissionRevision(tx: Prisma.TransactionClient, topicId: string): Promise<number> {
  const agg = await tx.moderationSubmission.aggregate({
    where: { topicId },
    _max: { revision: true },
  });
  return (agg._max.revision ?? 0) + 1;
}

export async function listOwnTopics(actor: Actor): Promise<{ items: ForumTopicSummaryDTO[] }> {
  const viewer = await forumViewer(actor);
  const rows = await db.forumTopic.findMany({
    where: {
      universityId: actor.universityId,
      authorId: actor.userId,
      status: { not: 'DELETED' },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: topicSelect,
  });
  return { items: rows.map((row) => toTopicSummary(row, viewer)) };
}

export async function getTopic(actor: Viewer, topicId: string): Promise<ForumTopicDTO> {
  const [row, viewer] = await Promise.all([loadTopicRow(actor, topicId), forumViewer(actor)]);
  const guest = isGuest(actor);
  const isOwnerOrMod = !guest && (viewer.moderator || row.authorId === actor.userId);
  if (
    row.moderationStatus === 'PENDING' ||
    row.moderationStatus === 'REJECTED' ||
    row.moderationStatus === 'DRAFT'
  ) {
    if (!isOwnerOrMod) throw notFound('topic');
  } else if (row.moderationStatus === 'REMOVED' && row.status !== 'HIDDEN') {
    if (!isOwnerOrMod) throw notFound('topic');
  }
  if (guest) return toTopicDTO(row, viewer, false);
  const follow = await db.forumTopicFollow.findUnique({
    where: { userId_topicId: { userId: actor.userId, topicId: row.id } },
    select: { userId: true },
  });
  return toTopicDTO(row, viewer, follow !== null);
}

export async function createTopic(actor: Actor, rawInput: CreateTopicInput): Promise<ForumTopicDTO> {
  const input = createTopicSchema.parse(rawInput);
  await enforceRateLimit(RATE_LIMITS.forumTopicCreate, actor.userId);
  const category = await db.forumCategory.findFirst({
    where: { id: input.categoryId, universityId: actor.universityId },
    select: { id: true, name: true, archivedAt: true },
  });
  if (!category) throw notFound('category');
  if (category.archivedAt) throw new AppError('CATEGORY_ARCHIVED', 'Bu kategoriye yeni konu açılamıyor.', 409);

  const now = new Date();
  const row = await db.$transaction(async (tx) => {
    const created = await tx.forumTopic.create({
      data: {
        universityId: actor.universityId,
        categoryId: category.id,
        authorId: actor.userId,
        title: input.title,
        body: input.body,
        moderationStatus: 'PENDING',
        submittedAt: now,
        publishedAt: null,
      },
      select: topicSelect,
    });
    const submission = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'FORUM_TOPIC',
        kind: 'INITIAL',
        topicId: created.id,
        authorId: actor.userId,
        revision: 1,
        snapshot: buildForumTopicSnapshot({
          title: created.title,
          body: created.body,
          categoryId: category.id,
          categoryName: created.category.name,
        }),
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });
    const authorNotification = await createNotificationRecord(tx, {
      userId: actor.userId,
      type: 'MODERATION',
      title: 'Konun incelemeye alındı',
      body: 'Konun incelemeye alındı. Yönetici onayından sonra yayınlanacak.',
      href: `/forum/konu/${created.id}`,
    });
    const staffEvents = await prepareStaffModerationNotifications(tx, {
      universityId: actor.universityId,
      excludeUserId: actor.userId,
      title: 'Onay bekleyen yeni forum konusu',
      body: `“${created.title}” konusu yönetici onayı bekliyor.`,
      href: `/yonetim/onay/${submission.id}`,
    });
    await appendUserEvents(tx, [
      { userId: actor.userId, type: 'notification.created', payload: { notification: authorNotification } },
      ...staffEvents,
    ]);
    return created;
  });
  return toTopicDTO(row, await forumViewer(actor), false);
}

type AuthoredRow = { authorId: string; status: string; createdAt: Date };

/** Explains why an author-only write matched no row (all of these answer without leaking other campuses). */
function authorWriteError(row: AuthoredRow | null, actor: Actor, openStatuses: readonly string[]): AppError {
  if (!row) return new AppError('NOT_FOUND', 'İçerik bulunamadı.', 404);
  if (row.authorId !== actor.userId) return new AppError('FORBIDDEN', 'Bu içerik üzerinde işlem yapamazsın.', 403);
  if (!openStatuses.includes(row.status)) {
    return new AppError('INVALID_STATE', 'Bu içerik artık düzenlenemez.', 409);
  }
  return new AppError(
    'EDIT_WINDOW_CLOSED',
    `Düzenleme süresi (${FORUM_LIMITS.editWindowMinutes} dakika) doldu.`,
    409,
  );
}

function editDeadline(now: Date): Date {
  return new Date(now.getTime() - FORUM_LIMITS.editWindowMinutes * 60_000);
}

export async function updateTopic(actor: Actor, topicId: string, rawInput: UpdateTopicInput): Promise<ForumTopicDTO> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const input = updateTopicSchema.parse(rawInput);
  await enforceRateLimit(RATE_LIMITS.forumEdit, actor.userId);
  const now = new Date();

  await db.$transaction(async (tx) => {
    const locked = await lockForumTopic(tx, id.data);
    if (!locked) throw notFound('topic');
    const topic = await tx.forumTopic.findFirst({
      where: { id: id.data, universityId: actor.universityId },
      select: {
        id: true,
        categoryId: true,
        authorId: true,
        title: true,
        body: true,
        status: true,
        moderationStatus: true,
        createdAt: true,
        category: { select: { name: true } },
      },
    });
    if (!topic) throw notFound('topic');
    if (topic.authorId !== actor.userId) {
      throw new AppError('FORBIDDEN', 'Bu içerik üzerinde işlem yapamazsın.', 403);
    }
    if (topic.status !== 'OPEN' || topic.moderationStatus === 'REMOVED') {
      throw new AppError('INVALID_STATE', 'Bu içerik artık düzenlenemez.', 409);
    }

    // Case A: REJECTED (or DRAFT) topic — edit directly, stays REJECTED until author calls submitTopic.
    if (topic.moderationStatus === 'REJECTED' || topic.moderationStatus === 'DRAFT') {
      await tx.forumTopic.update({
        where: { id: topic.id },
        data: {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
          editedAt: now,
        },
      });
      return;
    }

    // Case B: PENDING topic — edit directly and supersede open INITIAL submission with updated snapshot.
    if (topic.moderationStatus === 'PENDING') {
      const nextTitle = input.title ?? topic.title;
      const nextBody = input.body ?? topic.body;
      await tx.forumTopic.update({
        where: { id: topic.id },
        data: {
          title: nextTitle,
          body: nextBody,
          editedAt: now,
        },
      });
      await tx.moderationSubmission.updateMany({
        where: { topicId: topic.id, decision: 'PENDING' },
        data: { decision: 'SUPERSEDED', decidedAt: now },
      });
      const revision = await nextTopicSubmissionRevision(tx, topic.id);
      await tx.moderationSubmission.create({
        data: {
          universityId: actor.universityId,
          target: 'FORUM_TOPIC',
          kind: 'INITIAL',
          topicId: topic.id,
          authorId: actor.userId,
          revision,
          snapshot: buildForumTopicSnapshot({
            title: nextTitle,
            body: nextBody,
            categoryId: topic.categoryId,
            categoryName: topic.category.name,
          }),
          decision: 'PENDING',
          submittedAt: now,
        },
      });
      return;
    }

    // Case C: APPROVED topic — subject to 15-min edit window; significant edits stay in EDIT submission while live stays unchanged.
    if (topic.createdAt < editDeadline(now)) {
      throw new AppError(
        'EDIT_WINDOW_CLOSED',
        `Düzenleme süresi (${FORUM_LIMITS.editWindowMinutes} dakika) doldu.`,
        409,
      );
    }

    const openEdit = await tx.moderationSubmission.findFirst({
      where: { topicId: topic.id, decision: 'PENDING', kind: 'EDIT' },
      orderBy: { revision: 'desc' },
      select: { id: true, snapshot: true },
    });
    const openSnap = openEdit ? parseForumTopicSnapshot(openEdit.snapshot) : null;
    const nextTitle = input.title ?? openSnap?.title ?? topic.title;
    const nextBody = input.body ?? openSnap?.body ?? topic.body;

    const significant = isSignificantTopicEdit(
      { title: topic.title, body: topic.body },
      { title: nextTitle, body: nextBody },
    );
    if (!significant && !openEdit) {
      await tx.forumTopic.update({
        where: { id: topic.id },
        data: { title: nextTitle, body: nextBody, editedAt: now },
      });
      return;
    }

    await tx.moderationSubmission.updateMany({
      where: { topicId: topic.id, decision: 'PENDING' },
      data: { decision: 'SUPERSEDED', decidedAt: now },
    });
    const revision = await nextTopicSubmissionRevision(tx, topic.id);
    const submission = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'FORUM_TOPIC',
        kind: 'EDIT',
        topicId: topic.id,
        authorId: actor.userId,
        revision,
        snapshot: buildForumTopicSnapshot({
          title: nextTitle,
          body: nextBody,
          categoryId: topic.categoryId,
          categoryName: topic.category.name,
        }),
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });
    const authorNotification = await createNotificationRecord(tx, {
      userId: actor.userId,
      type: 'MODERATION',
      title: 'Düzenlemen incelemeye alındı',
      body: 'Düzenlemen yönetici onayı bekliyor. Onaylanana kadar konun mevcut haliyle yayında kalır.',
      href: `/forum/konu/${topic.id}`,
    });
    const staffEvents = await prepareStaffModerationNotifications(tx, {
      universityId: actor.universityId,
      excludeUserId: actor.userId,
      title: 'Onay bekleyen forum konusu düzenlemesi',
      body: `“${nextTitle}” konusundaki düzenleme yönetici onayı bekliyor.`,
      href: `/yonetim/onay/${submission.id}`,
    });
    await appendUserEvents(tx, [
      { userId: actor.userId, type: 'notification.created', payload: { notification: authorNotification } },
      ...staffEvents,
    ]);
  });

  return getTopic(actor, id.data);
}

/** Resubmits a REJECTED topic for moderation review. Idempotent when already PENDING. */
export async function submitTopic(actor: Actor, topicId: string): Promise<ForumTopicDTO> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const now = new Date();

  await db.$transaction(async (tx) => {
    const locked = await lockForumTopic(tx, id.data);
    if (!locked) throw notFound('topic');
    const topic = await tx.forumTopic.findFirst({
      where: { id: id.data, universityId: actor.universityId },
      select: {
        id: true,
        categoryId: true,
        authorId: true,
        title: true,
        body: true,
        status: true,
        moderationStatus: true,
        category: { select: { name: true } },
      },
    });
    if (!topic) throw notFound('topic');
    if (topic.authorId !== actor.userId) {
      throw new AppError('FORBIDDEN', 'Bu konu üzerinde işlem yapamazsın.', 403);
    }
    if (topic.moderationStatus === 'PENDING') {
      return;
    }
    if (topic.moderationStatus !== 'REJECTED' || topic.status !== 'OPEN') {
      throw new AppError('INVALID_STATE', 'Bu konu yeniden onaya gönderilemez.', 409);
    }

    await tx.forumTopic.update({
      where: { id: topic.id },
      data: {
        moderationStatus: 'PENDING',
        submittedAt: now,
        rejectionReason: null,
      },
    });
    await tx.moderationSubmission.updateMany({
      where: { topicId: topic.id, decision: 'PENDING' },
      data: { decision: 'SUPERSEDED', decidedAt: now },
    });
    const revision = await nextTopicSubmissionRevision(tx, topic.id);
    const submission = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'FORUM_TOPIC',
        kind: 'INITIAL',
        topicId: topic.id,
        authorId: actor.userId,
        revision,
        snapshot: buildForumTopicSnapshot({
          title: topic.title,
          body: topic.body,
          categoryId: topic.categoryId,
          categoryName: topic.category.name,
        }),
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });
    const authorNotification = await createNotificationRecord(tx, {
      userId: actor.userId,
      type: 'MODERATION',
      title: 'Konun incelemeye alındı',
      body: 'Konun incelemeye alındı. Yönetici onayından sonra yayınlanacak.',
      href: `/forum/konu/${topic.id}`,
    });
    const staffEvents = await prepareStaffModerationNotifications(tx, {
      universityId: actor.universityId,
      excludeUserId: actor.userId,
      title: 'Onay bekleyen yeni forum konusu',
      body: `“${topic.title}” konusu yönetici onayı bekliyor.`,
      href: `/yonetim/onay/${submission.id}`,
    });
    await appendUserEvents(tx, [
      { userId: actor.userId, type: 'notification.created', payload: { notification: authorNotification } },
      ...staffEvents,
    ]);
  });

  return getTopic(actor, id.data);
}

export async function deleteTopic(actor: Actor, topicId: string): Promise<{ id: string; status: 'DELETED' }> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const now = new Date();
  await db.$transaction(async (tx) => {
    const { count } = await tx.forumTopic.updateMany({
      where: { id: id.data, universityId: actor.universityId, authorId: actor.userId, status: { in: [...READABLE] } },
      data: { status: 'DELETED', pinned: false },
    });
    if (count === 0) {
      const row = await tx.forumTopic.findFirst({
        where: { id: id.data, universityId: actor.universityId },
        select: { authorId: true, status: true },
      });
      if (!row) throw notFound('topic');
      if (row.authorId !== actor.userId) throw new AppError('FORBIDDEN', 'Bu konuyu silemezsin.', 403);
      if (row.status !== 'DELETED') throw new AppError('INVALID_STATE', 'Bu konu silinemez.', 409);
      return;
    }
    await tx.moderationSubmission.updateMany({
      where: { topicId: id.data, decision: 'PENDING' },
      data: { decision: 'WITHDRAWN', decidedAt: now },
    });
  });
  return { id: id.data, status: 'DELETED' };
}

// ---- Posts ---------------------------------------------------------------------------------------

const postsCursor = z.object({ at: cursorDate, id: cursorId });

export async function listPosts(actor: Viewer, topicId: string, rawInput: ListPostsQueryInput = {}): Promise<ForumPostPageDTO> {
  const input = listPostsQuerySchema.parse(rawInput);
  const [topic, viewer] = await Promise.all([loadTopicRow(actor, topicId), forumViewer(actor)]);
  // Unapproved topics are invisible to non-author/non-moderators.
  if (topic.moderationStatus !== 'APPROVED' && !viewer.moderator && topic.authorId !== actor.userId) {
    throw notFound('topic');
  }
  // Hidden topics are a placeholder for members; their replies are not served.
  if (topic.status === 'HIDDEN' && !viewer.moderator) throw notFound('topic');

  const and: Prisma.ForumPostWhereInput[] = [{ topicId: topic.id }];
  const boundary = decodeCursor('forum-posts', input.cursor, postsCursor);
  if (boundary) {
    const at = new Date(boundary.at);
    and.push({ OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: boundary.id } }] });
  }
  const rows = await db.forumPost.findMany({
    where: { AND: and },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: input.limit + 1,
    select: postSelect,
  });
  const page = rows.slice(0, input.limit);
  const last = page[page.length - 1];
  const now = new Date();
  return {
    items: page.map((row) => toPostDTO(row, topic.status, viewer, now)),
    nextCursor:
      rows.length > input.limit && last
        ? encodeCursor('forum-posts', { at: last.createdAt.toISOString(), id: last.id })
        : null,
  };
}

export async function createPost(actor: Actor, topicId: string, rawInput: CreatePostInput): Promise<ForumPostDTO> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const input = createPostSchema.parse(rawInput);
  const moderator = isModerator(actor);
  await enforceRateLimit(RATE_LIMITS.forumPostInterval, actor.userId);
  await enforceRateLimit(RATE_LIMITS.forumPostCreate, actor.userId);

  const created = await db.$transaction(async (tx) => {
    // One conditional UPDATE both checks that replies are allowed and serialises writers on the topic row,
    // so postCount always equals the number of reply rows even under concurrent replies.
    const { count } = await tx.forumTopic.updateMany({
      where: {
        id: id.data,
        universityId: actor.universityId,
        moderationStatus: 'APPROVED',
        status: moderator ? { in: [...READABLE] } : 'OPEN',
      },
      data: { postCount: { increment: 1 }, lastPostAt: new Date() },
    });
    if (count === 0) {
      const topic = await tx.forumTopic.findFirst({
        where: { id: id.data, universityId: actor.universityId },
        select: { status: true, moderationStatus: true },
      });
      if (!topic || topic.moderationStatus !== 'APPROVED' || (topic.status === 'HIDDEN' && !moderator)) {
        throw notFound('topic');
      }
      if (topic.status === 'LOCKED') throw new AppError('TOPIC_LOCKED', 'Bu konu kilitli; yanıt yazılamıyor.', 409);
      throw new AppError('TOPIC_UNAVAILABLE', 'Bu konuya yanıt yazılamıyor.', 409);
    }
    const topic = await tx.forumTopic.findUniqueOrThrow({
      where: { id: id.data },
      select: { id: true, title: true, authorId: true },
    });
    const post = await tx.forumPost.create({
      data: { topicId: topic.id, authorId: actor.userId, body: input.body },
      select: postSelect,
    });
    await notifyReply(tx, {
      topicId: topic.id,
      topicTitle: topic.title,
      topicAuthorId: topic.authorId,
      postId: post.id,
      postBody: post.body,
      postAuthorId: actor.userId,
      postAuthorName: actor.displayName,
    });
    return post;
  });
  return toPostDTO(created, 'OPEN', await forumViewer(actor));
}

export async function updatePost(actor: Actor, postId: string, rawInput: UpdatePostInput): Promise<ForumPostDTO> {
  const id = forumIdSchema.safeParse(postId);
  if (!id.success) throw notFound('post');
  const input = updatePostSchema.parse(rawInput);
  await enforceRateLimit(RATE_LIMITS.forumEdit, actor.userId);
  const now = new Date();
  const { count } = await db.forumPost.updateMany({
    where: {
      id: id.data,
      authorId: actor.userId,
      status: 'VISIBLE',
      createdAt: { gte: editDeadline(now) },
      topic: { universityId: actor.universityId, moderationStatus: 'APPROVED', status: 'OPEN' },
    },
    data: { body: input.body, editedAt: now },
  });
  if (count === 0) {
    const row = await db.forumPost.findFirst({
      where: { id: id.data, topic: { universityId: actor.universityId } },
      select: { authorId: true, status: true, createdAt: true, topic: { select: { status: true, moderationStatus: true } } },
    });
    const topicClosed = row !== null && (row.topic.status !== 'OPEN' || row.topic.moderationStatus !== 'APPROVED');
    const state = row ? { ...row, status: row.status === 'VISIBLE' && topicClosed ? 'CLOSED' : row.status } : null;
    throw authorWriteError(state, actor, ['VISIBLE']);
  }
  const row = await db.forumPost.findUniqueOrThrow({
    where: { id: id.data },
    select: { ...postSelect, topic: { select: { status: true } } },
  });
  return toPostDTO(row, row.topic.status, await forumViewer(actor));
}

export async function deletePost(actor: Actor, postId: string): Promise<{ id: string; status: 'DELETED' }> {
  const id = forumIdSchema.safeParse(postId);
  if (!id.success) throw notFound('post');
  const { count } = await db.forumPost.updateMany({
    where: { id: id.data, authorId: actor.userId, status: 'VISIBLE', topic: { universityId: actor.universityId } },
    data: { status: 'DELETED' },
  });
  if (count === 0) {
    const row = await db.forumPost.findFirst({
      where: { id: id.data, topic: { universityId: actor.universityId } },
      select: { authorId: true, status: true },
    });
    if (!row) throw notFound('post');
    if (row.authorId !== actor.userId) throw new AppError('FORBIDDEN', 'Bu yanıtı silemezsin.', 403);
    if (row.status !== 'DELETED') throw new AppError('INVALID_STATE', 'Bu yanıt silinemez.', 409);
  }
  return { id: id.data, status: 'DELETED' };
}

// ---- Follow --------------------------------------------------------------------------------------

export async function setFollow(actor: Actor, topicId: string, following: boolean): Promise<ForumFollowDTO> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  await enforceRateLimit(RATE_LIMITS.forumFollow, actor.userId);
  const topic = await db.forumTopic.findFirst({
    where: { id: id.data, universityId: actor.universityId },
    select: { id: true, status: true, moderationStatus: true, authorId: true },
  });
  if (!topic || topic.moderationStatus !== 'APPROVED') throw notFound('topic');
  if (following) {
    if (topic.status !== 'OPEN' && topic.status !== 'LOCKED') {
      throw new AppError('TOPIC_UNAVAILABLE', 'Bu konu takip edilemez.', 409);
    }
    await db.forumTopicFollow.upsert({
      where: { userId_topicId: { userId: actor.userId, topicId: topic.id } },
      create: { userId: actor.userId, topicId: topic.id },
      update: {},
    });
  } else {
    await db.forumTopicFollow.deleteMany({ where: { userId: actor.userId, topicId: topic.id } });
  }
  return { topicId: topic.id, following };
}
