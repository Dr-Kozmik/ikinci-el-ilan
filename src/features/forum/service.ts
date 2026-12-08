import 'server-only';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { forumViewer, visibleTopicWhere } from './access';
import {
  FORUM_LIMITS,
  createPostSchema,
  createTopicSchema,
  forumIdSchema,
  forumSlugSchema,
  listPostsQuerySchema,
  listTopicsQuerySchema,
  updatePostSchema,
  updateTopicSchema,
  type CreatePostInput,
  type CreateTopicInput,
  type ForumCategoryDTO,
  type ForumFollowDTO,
  type ForumPostDTO,
  type ForumPostPageDTO,
  type ForumTopicDTO,
  type ForumTopicPageDTO,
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
      where: { universityId: actor.universityId, status: { in: [...READABLE] } },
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

export async function getTopic(actor: Viewer, topicId: string): Promise<ForumTopicDTO> {
  const [row, viewer] = await Promise.all([loadTopicRow(actor, topicId), forumViewer(actor)]);
  if (isGuest(actor)) return toTopicDTO(row, viewer, false);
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
    select: { id: true, archivedAt: true },
  });
  if (!category) throw notFound('category');
  if (category.archivedAt) throw new AppError('CATEGORY_ARCHIVED', 'Bu kategoriye yeni konu açılamıyor.', 409);

  const row = await db.forumTopic.create({
    data: {
      universityId: actor.universityId,
      categoryId: category.id,
      authorId: actor.userId,
      title: input.title,
      body: input.body,
    },
    select: topicSelect,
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
  const { count } = await db.forumTopic.updateMany({
    where: {
      id: id.data,
      universityId: actor.universityId,
      authorId: actor.userId,
      status: 'OPEN',
      createdAt: { gte: editDeadline(now) },
    },
    data: { ...(input.title === undefined ? {} : { title: input.title }), ...(input.body === undefined ? {} : { body: input.body }), editedAt: now },
  });
  if (count === 0) {
    const row = await db.forumTopic.findFirst({
      where: { id: id.data, universityId: actor.universityId },
      select: { authorId: true, status: true, createdAt: true },
    });
    throw authorWriteError(row, actor, ['OPEN']);
  }
  return getTopic(actor, id.data);
}

export async function deleteTopic(actor: Actor, topicId: string): Promise<{ id: string; status: 'DELETED' }> {
  const id = forumIdSchema.safeParse(topicId);
  if (!id.success) throw notFound('topic');
  const { count } = await db.forumTopic.updateMany({
    where: { id: id.data, universityId: actor.universityId, authorId: actor.userId, status: { in: [...READABLE] } },
    data: { status: 'DELETED', pinned: false },
  });
  if (count === 0) {
    const row = await db.forumTopic.findFirst({
      where: { id: id.data, universityId: actor.universityId },
      select: { authorId: true, status: true },
    });
    if (!row) throw notFound('topic');
    if (row.authorId !== actor.userId) throw new AppError('FORBIDDEN', 'Bu konuyu silemezsin.', 403);
    if (row.status !== 'DELETED') throw new AppError('INVALID_STATE', 'Bu konu silinemez.', 409);
  }
  return { id: id.data, status: 'DELETED' };
}

// ---- Posts ---------------------------------------------------------------------------------------

const postsCursor = z.object({ at: cursorDate, id: cursorId });

export async function listPosts(actor: Viewer, topicId: string, rawInput: ListPostsQueryInput = {}): Promise<ForumPostPageDTO> {
  const input = listPostsQuerySchema.parse(rawInput);
  const [topic, viewer] = await Promise.all([loadTopicRow(actor, topicId), forumViewer(actor)]);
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
        status: moderator ? { in: [...READABLE] } : 'OPEN',
      },
      data: { postCount: { increment: 1 }, lastPostAt: new Date() },
    });
    if (count === 0) {
      const topic = await tx.forumTopic.findFirst({
        where: { id: id.data, universityId: actor.universityId },
        select: { status: true },
      });
      if (!topic || (topic.status === 'HIDDEN' && !moderator)) throw notFound('topic');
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
      topic: { universityId: actor.universityId, status: 'OPEN' },
    },
    data: { body: input.body, editedAt: now },
  });
  if (count === 0) {
    const row = await db.forumPost.findFirst({
      where: { id: id.data, topic: { universityId: actor.universityId } },
      select: { authorId: true, status: true, createdAt: true, topic: { select: { status: true } } },
    });
    const state = row ? { ...row, status: row.status === 'VISIBLE' && row.topic.status !== 'OPEN' ? 'CLOSED' : row.status } : null;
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
    select: { id: true, status: true, authorId: true },
  });
  if (!topic) throw notFound('topic');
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
