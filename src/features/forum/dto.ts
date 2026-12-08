import type { Prisma } from '@/generated/prisma/client';
import {
  topicExcerpt,
  type ForumAuthorDTO,
  type ForumCategoryDTO,
  type ForumPostDTO,
  type ForumTopicDTO,
  type ForumTopicSummaryDTO,
} from './contracts';
import { contentVisibility, postPermissions, topicPermissions, type ForumViewer } from './policy';

const authorSelect = {
  select: { id: true, profile: { select: { displayName: true } } },
} satisfies { select: Prisma.UserSelect };

export const topicSelect = {
  id: true,
  authorId: true,
  title: true,
  body: true,
  status: true,
  pinned: true,
  postCount: true,
  lastPostAt: true,
  editedAt: true,
  createdAt: true,
  category: { select: { id: true, slug: true, name: true } },
  author: authorSelect,
} satisfies Prisma.ForumTopicSelect;
export type ForumTopicRow = Prisma.ForumTopicGetPayload<{ select: typeof topicSelect }>;

export const postSelect = {
  id: true,
  topicId: true,
  authorId: true,
  body: true,
  status: true,
  editedAt: true,
  createdAt: true,
  author: authorSelect,
} satisfies Prisma.ForumPostSelect;
export type ForumPostRow = Prisma.ForumPostGetPayload<{ select: typeof postSelect }>;

export const categorySelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  sortOrder: true,
  archivedAt: true,
} satisfies Prisma.ForumCategorySelect;
export type ForumCategoryRow = Prisma.ForumCategoryGetPayload<{ select: typeof categorySelect }>;

export function toAuthorDTO(author: ForumTopicRow['author'], viewer?: ForumViewer): ForumAuthorDTO {
  const displayName = author.profile?.displayName ?? 'Kampüs üyesi';
  return viewer?.guest ? { displayName } : { id: author.id, displayName };
}

export function toCategoryDTO(row: ForumCategoryRow, topicCount?: number): ForumCategoryDTO {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    archived: row.archivedAt !== null,
    ...(topicCount === undefined ? {} : { topicCount }),
  };
}

export function toTopicSummary(row: ForumTopicRow, viewer: ForumViewer): ForumTopicSummaryDTO {
  const { state, canSee } = contentVisibility(row.status, row.authorId, viewer);
  return {
    id: row.id,
    category: row.category,
    title: canSee ? row.title : null,
    excerpt: canSee ? topicExcerpt(row.body) : null,
    state,
    status: row.status,
    pinned: row.pinned,
    locked: row.status === 'LOCKED',
    postCount: row.postCount,
    author: canSee ? toAuthorDTO(row.author, viewer) : null,
    createdAt: row.createdAt.toISOString(),
    lastPostAt: row.lastPostAt.toISOString(),
  };
}

export function toTopicDTO(row: ForumTopicRow, viewer: ForumViewer, following: boolean, now: Date = new Date()): ForumTopicDTO {
  const { excerpt: _excerpt, ...summary } = toTopicSummary(row, viewer);
  void _excerpt;
  const { canSee } = contentVisibility(row.status, row.authorId, viewer);
  return {
    ...summary,
    body: canSee ? row.body : null,
    edited: row.editedAt !== null,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    following,
    permissions: topicPermissions(row, viewer, now),
  };
}

export function toPostDTO(
  row: ForumPostRow,
  topicStatus: ForumTopicRow['status'],
  viewer: ForumViewer,
  now: Date = new Date(),
): ForumPostDTO {
  const { state, canSee } = contentVisibility(row.status, row.authorId, viewer);
  return {
    id: row.id,
    topicId: row.topicId,
    body: canSee ? row.body : null,
    state,
    author: canSee ? toAuthorDTO(row.author, viewer) : null,
    createdAt: row.createdAt.toISOString(),
    edited: row.editedAt !== null,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    permissions: postPermissions(row, topicStatus, viewer, now),
  };
}
