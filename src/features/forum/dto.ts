import type { Prisma } from '@/generated/prisma/client';
import { parseForumTopicSnapshot } from '@/features/moderation/snapshots';
import {
  topicExcerpt,
  type ForumAttachmentDTO,
  type ForumAuthorDTO,
  type ForumCategoryDTO,
  type ForumPostDTO,
  type ForumTopicDTO,
  type ForumTopicPendingEditDTO,
  type ForumTopicSummaryDTO,
} from './contracts';
import { contentVisibility, postPermissions, topicPermissions, type ForumViewer } from './policy';

const authorSelect = {
  select: { id: true, profile: { select: { displayName: true } } },
} satisfies { select: Prisma.UserSelect };

const attachmentSelect = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  kind: true,
  revisionState: true,
  createdAt: true,
} satisfies Prisma.ForumAttachmentSelect;

export const topicSelect = {
  id: true,
  authorId: true,
  title: true,
  body: true,
  status: true,
  moderationStatus: true,
  publishedAt: true,
  submittedAt: true,
  rejectionReason: true,
  removalReason: true,
  pinned: true,
  postCount: true,
  lastPostAt: true,
  editedAt: true,
  createdAt: true,
  category: { select: { id: true, slug: true, name: true } },
  author: authorSelect,
  attachments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: attachmentSelect },
  submissions: {
    where: { decision: 'PENDING', kind: 'EDIT' },
    orderBy: { revision: 'desc' },
    take: 1,
    select: {
      id: true,
      revision: true,
      submittedAt: true,
      snapshot: true,
    },
  },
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
  attachments: { where: { revisionState: 'LIVE' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: attachmentSelect },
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

type AttachmentRow = ForumTopicRow['attachments'][number];

export function toForumAttachmentDTO(row: AttachmentRow, showState: boolean): ForumAttachmentDTO {
  return {
    id: row.id,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    kind: row.kind,
    url: `/api/forum/attachments/${row.id}`,
    ...(showState ? { revisionState: row.revisionState } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

function canSeeModerationMetadata(row: Pick<ForumTopicRow, 'authorId'>, viewer: ForumViewer): boolean {
  return viewer.moderator || (!viewer.guest && viewer.userId !== null && row.authorId === viewer.userId);
}

function extractPendingEdit(row: ForumTopicRow, viewer: ForumViewer): ForumTopicPendingEditDTO | null {
  if (!canSeeModerationMetadata(row, viewer)) return null;
  const pending = row.submissions[0];
  if (!pending) return null;
  const snapshot = parseForumTopicSnapshot(pending.snapshot);
  if (!snapshot) return null;
  return {
    submissionId: pending.id,
    revision: pending.revision,
    submittedAt: pending.submittedAt.toISOString(),
    title: snapshot.title,
    body: snapshot.body,
    proposedAttachments: row.attachments
      .filter((att) => att.revisionState === 'PROPOSED')
      .map((att) => toForumAttachmentDTO(att, true)),
    deletedAttachmentIds: row.attachments.filter((att) => att.revisionState === 'PROPOSED_DELETE').map((att) => att.id),
  };
}

export function toTopicSummary(row: ForumTopicRow, viewer: ForumViewer): ForumTopicSummaryDTO {
  const { state, canSee } = contentVisibility(row.status, row.authorId, viewer);
  const showMeta = canSeeModerationMetadata(row, viewer);
  return {
    id: row.id,
    category: row.category,
    title: canSee ? row.title : null,
    excerpt: canSee ? topicExcerpt(row.body) : null,
    state,
    status: row.status,
    moderationStatus: row.moderationStatus,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    submittedAt: showMeta && row.submittedAt ? row.submittedAt.toISOString() : null,
    rejectionReason: showMeta ? row.rejectionReason : null,
    removalReason: showMeta ? row.removalReason : null,
    pendingEdit: extractPendingEdit(row, viewer),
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
    // Live attachments (PROPOSED_DELETE stays live until the edit is approved); proposals live in pendingEdit.
    attachments: canSee
      ? row.attachments
          .filter((att) => att.revisionState !== 'PROPOSED')
          .map((att) => toForumAttachmentDTO(att, canSeeModerationMetadata(row, viewer)))
      : [],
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
    attachments: canSee ? row.attachments.map((att) => toForumAttachmentDTO(att, false)) : [],
    state,
    author: canSee ? toAuthorDTO(row.author, viewer) : null,
    createdAt: row.createdAt.toISOString(),
    edited: row.editedAt !== null,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    permissions: postPermissions(row, topicStatus, viewer, now),
  };
}
