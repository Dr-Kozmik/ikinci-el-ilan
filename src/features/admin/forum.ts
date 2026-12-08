import 'server-only';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import {
  FORUM_POST_STATUSES,
  FORUM_TOPIC_STATUSES,
  forumIdSchema,
  forumModerationReasonSchema,
  manageCategorySchema,
  type ForumModerationResultDTO,
} from '@/features/forum/contracts';
import { hidePost, hideTopic, lockTopic, manageCategory, pinTopic, restorePost, restoreTopic, unlockTopic } from '@/features/forum/moderation';
import type { AdminPageDTO } from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

const query = z.strictObject({
  q: z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(80))
    .optional()
    .transform((value) => value || undefined),
  status: z.enum(FORUM_TOPIC_STATUSES).optional(),
  cursor: z.string().trim().min(1).max(512).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(100))
    .default(25),
});
export type ListAdminForumTopicsInput = z.input<typeof query>;

export type AdminForumTopicDTO = {
  id: string;
  title: string;
  category: { id: string; name: string };
  status: (typeof FORUM_TOPIC_STATUSES)[number];
  pinned: boolean;
  postCount: number;
  author: { id: string; displayName: string };
  createdAt: string;
  activeReportCount: number;
};

const authorSelect = { select: { id: true, name: true, profile: { select: { displayName: true } } } } as const;
const authorOf = (user: { id: string; name: string; profile: { displayName: string } | null }) => ({
  id: user.id,
  displayName: user.profile?.displayName ?? user.name,
});

/** Every topic of the campus (including hidden/deleted) for moderators; B's member-facing lists hide those. */
export async function listAdminForumTopics(
  actor: Actor,
  input: ListAdminForumTopicsInput,
): Promise<AdminPageDTO<AdminForumTopicDTO>> {
  assertModerator(actor);
  const { q, status, cursor, limit } = query.parse(input);
  const rows = await db.forumTopic.findMany({
    where: {
      universityId: actor.universityId,
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { body: { contains: q, mode: 'insensitive' } }] } : {}),
      ...keysetWhere(decodeCursor(cursor), 'desc'),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      id: true,
      title: true,
      status: true,
      pinned: true,
      postCount: true,
      createdAt: true,
      category: { select: { id: true, name: true } },
      author: authorSelect,
      _count: { select: { reports: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } },
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    items: page.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      status: row.status,
      pinned: row.pinned,
      postCount: row.postCount,
      author: authorOf(row.author),
      createdAt: row.createdAt.toISOString(),
      activeReportCount: row._count.reports,
    })),
    nextCursor,
  };
}

export type AdminForumPostDTO = {
  id: string;
  excerpt: string;
  status: (typeof FORUM_POST_STATUSES)[number];
  author: { id: string; displayName: string };
  createdAt: string;
  activeReportCount: number;
};

export type AdminForumTopicDetailDTO = AdminForumTopicDTO & { body: string; posts: AdminPageDTO<AdminForumPostDTO> };

export async function getAdminForumTopic(actor: Actor, topicId: string, cursor?: string): Promise<AdminForumTopicDetailDTO> {
  assertModerator(actor);
  const id = forumIdSchema.parse(topicId);
  const topic = await db.forumTopic.findFirst({
    where: { id, universityId: actor.universityId },
    select: {
      id: true,
      title: true,
      body: true,
      status: true,
      pinned: true,
      postCount: true,
      createdAt: true,
      category: { select: { id: true, name: true } },
      author: authorSelect,
      _count: { select: { reports: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } },
    },
  });
  if (!topic) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
  const limit = 25;
  const rows = await db.forumPost.findMany({
    where: { topicId: id, ...keysetWhere(decodeCursor(cursor), 'asc') },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    select: {
      id: true,
      body: true,
      status: true,
      createdAt: true,
      author: authorSelect,
      _count: { select: { reports: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } },
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    id: topic.id,
    title: topic.title,
    body: topic.body,
    category: topic.category,
    status: topic.status,
    pinned: topic.pinned,
    postCount: topic.postCount,
    author: authorOf(topic.author),
    createdAt: topic.createdAt.toISOString(),
    activeReportCount: topic._count.reports,
    posts: {
      items: page.map((row) => ({
        id: row.id,
        excerpt: row.body.length > 400 ? `${row.body.slice(0, 400)}…` : row.body,
        status: row.status,
        author: authorOf(row.author),
        createdAt: row.createdAt.toISOString(),
        activeReportCount: row._count.reports,
      })),
      nextCursor,
    },
  };
}

export type AdminForumCategoryDTO = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  archived: boolean;
  topicCount: number;
};

export async function listAdminForumCategories(actor: Actor): Promise<{ items: AdminForumCategoryDTO[] }> {
  assertModerator(actor);
  const rows = await db.forumCategory.findMany({
    where: { universityId: actor.universityId } satisfies Prisma.ForumCategoryWhereInput,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    select: { id: true, slug: true, name: true, description: true, sortOrder: true, archivedAt: true, _count: { select: { topics: true } } },
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      sortOrder: row.sortOrder,
      archived: row.archivedAt !== null,
      topicCount: row._count.topics,
    })),
  };
}

// ---- Actions: thin validated dispatchers over Paket B's moderation module ------------------------------

export const topicActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('hide'), reason: forumModerationReasonSchema }),
  z.strictObject({ action: z.literal('restore'), reason: forumModerationReasonSchema }),
  z.strictObject({ action: z.literal('lock'), reason: forumModerationReasonSchema }),
  z.strictObject({ action: z.literal('unlock'), reason: forumModerationReasonSchema }),
  z.strictObject({ action: z.literal('pin'), pinned: z.boolean(), reason: forumModerationReasonSchema }),
]);
export type TopicActionInput = z.input<typeof topicActionSchema>;

export async function moderateForumTopic(actor: Actor, topicId: string, input: unknown): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const id = forumIdSchema.parse(topicId);
  const body = topicActionSchema.parse(input);
  switch (body.action) {
    case 'hide':
      return hideTopic(actor, id, { reason: body.reason });
    case 'restore':
      return restoreTopic(actor, id, { reason: body.reason });
    case 'lock':
      return lockTopic(actor, id, { reason: body.reason });
    case 'unlock':
      return unlockTopic(actor, id, { reason: body.reason });
    case 'pin':
      return pinTopic(actor, id, { pinned: body.pinned, reason: body.reason });
  }
}

export const postActionSchema = z.strictObject({
  action: z.enum(['hide', 'restore']),
  reason: forumModerationReasonSchema,
});

export async function moderateForumPost(actor: Actor, postId: string, input: unknown): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const id = forumIdSchema.parse(postId);
  const body = postActionSchema.parse(input);
  return body.action === 'hide' ? hidePost(actor, id, { reason: body.reason }) : restorePost(actor, id, { reason: body.reason });
}

/** MODERATOR+ for update/archive/unarchive; `create` is ADMIN only (checked in manageCategory). */
export async function manageForumCategory(actor: Actor, input: unknown): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  return manageCategory(actor, manageCategorySchema.parse(input) as z.input<typeof manageCategorySchema>);
}
