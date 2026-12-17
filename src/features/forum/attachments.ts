import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { appendUserEvents } from '@/features/events/service';
import { validateListingFileBytes } from '@/features/listings/file-validation';
import { prepareListingImage } from '@/features/listings/image-processing';
import { prepareStaffModerationNotifications } from '@/features/moderation/notifications';
import { buildForumTopicSnapshot, parseForumTopicSnapshot } from '@/features/moderation/snapshots';
import { isSignificantTopicEdit } from '@/features/moderation/significance';
import { createNotificationRecord } from '@/features/notifications/service';
import { db, lockForumTopic } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingFile, readStoredListingFile, storeListingFile } from '@/lib/storage';
import { isGuest, type Viewer } from '@/lib/viewer';
import { publicForumTopicWhere } from './access';
import { FORUM_ATTACHMENT_LIMITS, FORUM_LIMITS, forumIdSchema, type ForumAttachmentDTO } from './contracts';
import { toForumAttachmentDTO } from './dto';

const attachmentSelect = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  kind: true,
  revisionState: true,
  createdAt: true,
} satisfies Prisma.ForumAttachmentSelect;

const ACTIVE_STATES = ['LIVE', 'PROPOSED'] as const;

function parseId(value: string, what: 'topic' | 'post' | 'attachment'): string {
  const parsed = forumIdSchema.safeParse(value);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
}

function notFound(what: 'topic' | 'post' | 'attachment'): AppError {
  if (what === 'attachment') return new AppError('ATTACHMENT_NOT_FOUND', 'Ek bulunamadı.', 404);
  if (what === 'post') return new AppError('POST_NOT_FOUND', 'Yanıt bulunamadı.', 404);
  return new AppError('TOPIC_NOT_FOUND', 'Konu bulunamadı.', 404);
}

function editWindowOpen(createdAt: Date, now: Date): boolean {
  return createdAt.getTime() >= now.getTime() - FORUM_LIMITS.editWindowMinutes * 60_000;
}

/** Validates bytes (magic bytes, macro-free OOXML, UTF-8 text) and re-encodes images without metadata. */
async function prepareAttachment(file: Blob, fileName: string) {
  assert(file.size > 0, 'FILE_REQUIRED', 'Bir dosya seç.', 400);
  assert(file.size <= FORUM_ATTACHMENT_LIMITS.maxBytes, 'FILE_TOO_LARGE', FORUM_ATTACHMENT_LIMITS.tooLargeMessage, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const validated = validateListingFileBytes({
    bytes,
    fileName,
    mimeType: file.type,
    maxBytes: FORUM_ATTACHMENT_LIMITS.maxBytes,
    tooLargeMessage: FORUM_ATTACHMENT_LIMITS.tooLargeMessage,
  });
  if (validated.fileKind === 'IMAGE') {
    const processed = await prepareListingImage(file, {
      maxBytes: FORUM_ATTACHMENT_LIMITS.maxBytes,
      tooLargeMessage: FORUM_ATTACHMENT_LIMITS.tooLargeMessage,
    });
    const baseName = validated.safeFileName.replace(/\.[^.]+$/, '');
    return {
      bytes: processed.bytes,
      mimeType: processed.mimeType,
      sizeBytes: processed.sizeBytes,
      kind: 'IMAGE' as const,
      originalName: `${baseName}.webp`,
      extension: '.webp',
    };
  }
  return {
    bytes,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    kind: validated.fileKind,
    originalName: validated.safeFileName,
    extension: validated.extension,
  };
}

async function storeThenRegister<T>(
  prepared: Awaited<ReturnType<typeof prepareAttachment>>,
  register: (storageKey: string) => Promise<T>,
): Promise<T> {
  const storageKey = `forum-attachments/${randomUUID()}${prepared.extension}`;
  await storeListingFile(storageKey, prepared.bytes, prepared.mimeType);
  try {
    return await register(storageKey);
  } catch (error) {
    const registered = await db.forumAttachment
      .findUnique({ where: { storageKey }, select: { id: true } })
      .catch(() => undefined);
    if (registered === null) await discardStoredListingFile(storageKey);
    throw error;
  }
}

type LockedTopic = {
  id: string;
  universityId: string;
  categoryId: string;
  authorId: string;
  title: string;
  body: string;
  status: string;
  moderationStatus: string;
  createdAt: Date;
  category: { name: string };
};

async function loadOwnTopicForAttachments(tx: Prisma.TransactionClient, actor: Actor, topicId: string): Promise<LockedTopic> {
  if (!(await lockForumTopic(tx, topicId))) throw notFound('topic');
  const topic = await tx.forumTopic.findFirst({
    where: { id: topicId, universityId: actor.universityId },
    select: {
      id: true,
      universityId: true,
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
  if (topic.authorId !== actor.userId) throw new AppError('FORBIDDEN', 'Bu içerik üzerinde işlem yapamazsın.', 403);
  if (topic.status !== 'OPEN' || topic.moderationStatus === 'REMOVED') {
    throw new AppError('INVALID_STATE', 'Bu konunun ekleri artık değiştirilemez.', 409);
  }
  if (topic.moderationStatus === 'APPROVED' && !editWindowOpen(topic.createdAt, new Date())) {
    throw new AppError('EDIT_WINDOW_CLOSED', `Düzenleme süresi (${FORUM_LIMITS.editWindowMinutes} dakika) doldu.`, 409);
  }
  return topic;
}

async function attachmentIdsByState(tx: Prisma.TransactionClient, topicId: string) {
  const rows = await tx.forumAttachment.findMany({
    where: { topicId },
    select: { id: true, revisionState: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return {
    attachmentIds: rows.filter((row) => row.revisionState !== 'PROPOSED').map((row) => row.id),
    proposedAttachmentIds: rows.filter((row) => row.revisionState === 'PROPOSED').map((row) => row.id),
    deletedAttachmentIds: rows.filter((row) => row.revisionState === 'PROPOSED_DELETE').map((row) => row.id),
  };
}

async function nextRevision(tx: Prisma.TransactionClient, topicId: string): Promise<number> {
  const agg = await tx.moderationSubmission.aggregate({ where: { topicId }, _max: { revision: true } });
  return (agg._max.revision ?? 0) + 1;
}

/**
 * Keeps the moderation queue on the latest revision after an attachment change (ADR-017):
 * PENDING topics get a fresh INITIAL submission; APPROVED topics get (or refresh) an EDIT submission,
 * or the open EDIT is withdrawn when nothing is left to review.
 */
async function refreshTopicSubmission(tx: Prisma.TransactionClient, actor: Actor, topic: LockedTopic, now: Date) {
  if (topic.moderationStatus !== 'PENDING' && topic.moderationStatus !== 'APPROVED') return;
  const ids = await attachmentIdsByState(tx, topic.id);
  const openEdit =
    topic.moderationStatus === 'APPROVED'
      ? await tx.moderationSubmission.findFirst({
          where: { topicId: topic.id, decision: 'PENDING', kind: 'EDIT' },
          orderBy: { revision: 'desc' },
          select: { id: true, snapshot: true },
        })
      : null;
  const openSnap = openEdit ? parseForumTopicSnapshot(openEdit.snapshot) : null;
  const title = openSnap?.title ?? topic.title;
  const body = openSnap?.body ?? topic.body;

  if (topic.moderationStatus === 'APPROVED') {
    const textPending = isSignificantTopicEdit({ title: topic.title, body: topic.body }, { title, body });
    const attachmentsPending = ids.proposedAttachmentIds.length > 0 || ids.deletedAttachmentIds.length > 0;
    if (!textPending && !attachmentsPending) {
      if (openEdit) {
        await tx.moderationSubmission.update({ where: { id: openEdit.id }, data: { decision: 'WITHDRAWN', decidedAt: now } });
      }
      return;
    }
  }

  await tx.moderationSubmission.updateMany({
    where: { topicId: topic.id, decision: 'PENDING' },
    data: { decision: 'SUPERSEDED', decidedAt: now },
  });
  const submission = await tx.moderationSubmission.create({
    data: {
      universityId: actor.universityId,
      target: 'FORUM_TOPIC',
      kind: topic.moderationStatus === 'APPROVED' ? 'EDIT' : 'INITIAL',
      topicId: topic.id,
      authorId: actor.userId,
      revision: await nextRevision(tx, topic.id),
      snapshot: buildForumTopicSnapshot(
        { title, body, categoryId: topic.categoryId, categoryName: topic.category.name },
        ids,
      ),
      decision: 'PENDING',
      submittedAt: now,
    },
    select: { id: true },
  });
  await tx.forumAttachment.updateMany({
    where: { topicId: topic.id, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
    data: { pendingSubmissionId: submission.id },
  });

  // Notify only when an approved topic's edit enters review for the first time (no notification spam per file).
  if (topic.moderationStatus === 'APPROVED' && !openEdit) {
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
      body: `“${topic.title}” konusundaki düzenleme yönetici onayı bekliyor.`,
      href: `/yonetim/onay/${submission.id}`,
    });
    await appendUserEvents(tx, [
      { userId: actor.userId, type: 'notification.created', payload: { notification: authorNotification } },
      ...staffEvents,
    ]);
  }
}

/** Adds an attachment to the author's topic. Approved topics keep their live version; the file waits as PROPOSED. */
export async function uploadTopicAttachment(
  actor: Actor,
  topicId: string,
  file: Blob,
  fileName?: string,
): Promise<ForumAttachmentDTO> {
  const id = parseId(topicId, 'topic');
  await enforceRateLimit(RATE_LIMITS.forumAttachmentUpload, actor.userId);
  const precheck = await db.forumTopic.findFirst({
    where: { id, universityId: actor.universityId, authorId: actor.userId },
    select: { _count: { select: { attachments: { where: { revisionState: { in: [...ACTIVE_STATES] } } } } } },
  });
  if (!precheck) throw notFound('topic');
  assert(
    precheck._count.attachments < FORUM_ATTACHMENT_LIMITS.maxPerItem,
    'ATTACHMENT_LIMIT',
    FORUM_ATTACHMENT_LIMITS.tooManyMessage,
    409,
  );

  const prepared = await prepareAttachment(file, fileName || (file instanceof File ? file.name : ''));
  return storeThenRegister(prepared, (storageKey) =>
    db.$transaction(async (tx) => {
      const topic = await loadOwnTopicForAttachments(tx, actor, id);
      const active = await tx.forumAttachment.count({
        where: { topicId: id, revisionState: { in: [...ACTIVE_STATES] } },
      });
      assert(active < FORUM_ATTACHMENT_LIMITS.maxPerItem, 'ATTACHMENT_LIMIT', FORUM_ATTACHMENT_LIMITS.tooManyMessage, 409);
      const row = await tx.forumAttachment.create({
        data: {
          topicId: id,
          storageKey,
          originalName: prepared.originalName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          kind: prepared.kind,
          revisionState: topic.moderationStatus === 'APPROVED' ? 'PROPOSED' : 'LIVE',
        },
        select: attachmentSelect,
      });
      await refreshTopicSubmission(tx, actor, topic, new Date());
      return toForumAttachmentDTO(row, true);
    }),
  );
}

/** Removes an attachment from the author's topic; on approved topics a live file is only marked for removal. */
export async function deleteTopicAttachment(actor: Actor, topicId: string, attachmentId: string): Promise<{ ok: true }> {
  const id = parseId(topicId, 'topic');
  const attId = parseId(attachmentId, 'attachment');
  const discardKey = await db.$transaction(async (tx) => {
    const topic = await loadOwnTopicForAttachments(tx, actor, id);
    const att = await tx.forumAttachment.findFirst({
      where: { id: attId, topicId: id },
      select: { id: true, storageKey: true, revisionState: true },
    });
    if (!att) throw notFound('attachment');
    const now = new Date();
    if (topic.moderationStatus === 'APPROVED') {
      if (att.revisionState === 'PROPOSED_DELETE') return null;
      if (att.revisionState === 'LIVE') {
        await tx.forumAttachment.update({ where: { id: att.id }, data: { revisionState: 'PROPOSED_DELETE' } });
        await refreshTopicSubmission(tx, actor, topic, now);
        return null;
      }
    }
    await tx.forumAttachment.delete({ where: { id: att.id } });
    await refreshTopicSubmission(tx, actor, topic, now);
    return att.storageKey;
  });
  if (discardKey) await discardStoredListingFile(discardKey);
  return { ok: true };
}

/** Replies are published without pre-approval (ADR-017), so their attachments are live at once and follow the reply's visibility. */
export async function uploadPostAttachment(
  actor: Actor,
  postId: string,
  file: Blob,
  fileName?: string,
): Promise<ForumAttachmentDTO> {
  const id = parseId(postId, 'post');
  await enforceRateLimit(RATE_LIMITS.forumAttachmentUpload, actor.userId);
  const now = new Date();
  const post = await db.forumPost.findFirst({
    where: { id, authorId: actor.userId, topic: { universityId: actor.universityId } },
    select: {
      status: true,
      createdAt: true,
      topic: { select: { status: true, moderationStatus: true } },
      _count: { select: { attachments: true } },
    },
  });
  if (!post) throw notFound('post');
  if (post.status !== 'VISIBLE' || post.topic.status !== 'OPEN' || post.topic.moderationStatus !== 'APPROVED') {
    throw new AppError('INVALID_STATE', 'Bu yanıta artık ek eklenemez.', 409);
  }
  if (!editWindowOpen(post.createdAt, now)) {
    throw new AppError('EDIT_WINDOW_CLOSED', `Düzenleme süresi (${FORUM_LIMITS.editWindowMinutes} dakika) doldu.`, 409);
  }
  assert(post._count.attachments < FORUM_ATTACHMENT_LIMITS.maxPerItem, 'ATTACHMENT_LIMIT', FORUM_ATTACHMENT_LIMITS.tooManyMessage, 409);

  const prepared = await prepareAttachment(file, fileName || (file instanceof File ? file.name : ''));
  return storeThenRegister(prepared, (storageKey) =>
    db.$transaction(async (tx) => {
      const count = await tx.forumAttachment.count({ where: { postId: id } });
      assert(count < FORUM_ATTACHMENT_LIMITS.maxPerItem, 'ATTACHMENT_LIMIT', FORUM_ATTACHMENT_LIMITS.tooManyMessage, 409);
      const row = await tx.forumAttachment.create({
        data: {
          postId: id,
          storageKey,
          originalName: prepared.originalName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          kind: prepared.kind,
          revisionState: 'LIVE',
        },
        select: attachmentSelect,
      });
      return toForumAttachmentDTO(row, false);
    }),
  );
}

/**
 * Attachment bytes. Public: LIVE files of approved open/locked topics and visible replies of such topics.
 * Authors see their own files in any state; campus staff see everything of their campus. Images are readable
 * wherever the forum is readable (guests included); documents need a signed-in member. Everyone else gets 404.
 */
export async function readForumAttachment(viewer: Viewer, attachmentId: string) {
  const id = parseId(attachmentId, 'attachment');
  if (!isGuest(viewer)) await enforceRateLimit(RATE_LIMITS.forumAttachmentDownload, viewer.userId);
  const att = await db.forumAttachment.findFirst({
    where: {
      id,
      OR: [{ topic: { universityId: viewer.universityId } }, { post: { topic: { universityId: viewer.universityId } } }],
    },
    select: {
      storageKey: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      kind: true,
      revisionState: true,
      topicId: true,
      postId: true,
      topic: { select: { authorId: true } },
      post: { select: { authorId: true, status: true, topicId: true } },
    },
  });
  if (!att) throw notFound('attachment');

  const staff = !isGuest(viewer) && isModerator(viewer);
  const ownerId = att.topic?.authorId ?? att.post?.authorId ?? null;
  const isOwner = !isGuest(viewer) && ownerId === viewer.userId;
  let allowed = staff || isOwner;
  if (!allowed) {
    const publicTopicId = att.topicId ?? att.post?.topicId ?? null;
    const liveState = att.topicId ? att.revisionState !== 'PROPOSED' : att.post?.status === 'VISIBLE';
    if (publicTopicId && liveState) {
      const topic = await db.forumTopic.findFirst({
        where: { id: publicTopicId, ...publicForumTopicWhere(viewer.universityId) },
        select: { id: true },
      });
      allowed = topic !== null;
    }
  }
  if (!allowed) throw notFound('attachment');
  if (att.kind !== 'IMAGE' && isGuest(viewer)) {
    throw new AppError('UNAUTHENTICATED', 'Belgeyi indirmek için giriş yap.', 401);
  }
  const stored = await readStoredListingFile(att.storageKey, { mimeType: att.mimeType, sizeBytes: att.sizeBytes });
  return { ...stored, originalName: att.originalName, kind: att.kind };
}
