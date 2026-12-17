import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingFile, discardStoredListingImage } from '@/lib/storage';
import { applyListingModeration } from '@/features/admin/listings';
import { hidePost, hideTopic } from '@/features/forum/moderation';
import { createNotification } from '@/features/notifications/service';
import {
  ACTIVE_REPORT_STATUSES,
  REPORT_ACTIONS_BY_TARGET,
  REPORT_TARGET_COLUMN,
  canTransitionReport,
  createReportSchema,
  isTerminalReportStatus,
  reportTargetOf,
  reviewReportSchema,
  statusAfterAction,
  type ReportReviewAction,
  type ReportStatusValue,
  type ReportTargetType,
} from './contracts';

type BlockActor = { id: string; userId: string; universityId: string; role: string };

// ---- Creating reports (any verified member) -------------------------------------------------------------

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { originalCode?: string; kind?: string } } | null;
  return (
    candidate?.code === 'P2002' ||
    candidate?.cause?.originalCode === '23505' ||
    candidate?.cause?.kind === 'UniqueConstraintViolation'
  );
}

const DUPLICATE = () => new AppError('DUPLICATE_REPORT', 'Bu içeriği zaten bildirdin; ekibimiz inceliyor.', 409);
const SELF_REPORT = () => new AppError('SELF_REPORT', 'Kendi içeriğini bildiremezsin.', 400);

/** Verifies the target exists on the reporter's campus and may be reported by them. */
async function assertReportable(actor: BlockActor, type: ReportTargetType, id: string): Promise<void> {
  switch (type) {
    case 'LISTING': {
      const listing = await db.listing.findFirst({
        where: {
          id,
          universityId: actor.universityId,
          moderationStatus: 'APPROVED',
          status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
        },
        select: { sellerId: true },
      });
      if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      if (listing.sellerId === actor.userId) throw SELF_REPORT();
      return;
    }
    case 'CONVERSATION': {
      const conversation = await db.conversation.findFirst({
        where: { id, listing: { universityId: actor.universityId }, members: { some: { userId: actor.userId } } },
        select: { id: true },
      });
      if (!conversation) throw new AppError('NOT_FOUND', 'Sohbet bulunamadı.', 404);
      return;
    }
    case 'USER': {
      if (id === actor.userId) throw SELF_REPORT();
      const profile = await db.profile.findFirst({
        where: { userId: id, universityId: actor.universityId },
        select: { id: true },
      });
      if (!profile) throw new AppError('NOT_FOUND', 'Kullanıcı bulunamadı.', 404);
      return;
    }
    case 'FORUM_TOPIC': {
      const topic = await db.forumTopic.findFirst({
        where: {
          id,
          universityId: actor.universityId,
          moderationStatus: 'APPROVED',
          status: { in: ['OPEN', 'LOCKED'] },
        },
        select: { authorId: true },
      });
      if (!topic) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      if (topic.authorId === actor.userId) throw SELF_REPORT();
      return;
    }
    case 'FORUM_POST': {
      const post = await db.forumPost.findFirst({
        where: {
          id,
          status: 'VISIBLE',
          topic: {
            universityId: actor.universityId,
            moderationStatus: 'APPROVED',
            status: { in: ['OPEN', 'LOCKED'] },
          },
        },
        select: { authorId: true },
      });
      if (!post) throw new AppError('NOT_FOUND', 'Yanıt bulunamadı.', 404);
      if (post.authorId === actor.userId) throw SELF_REPORT();
      return;
    }
  }
}

export async function createReport(actor: BlockActor, input: unknown) {
  const data = createReportSchema.parse(input);
  const target = reportTargetOf(data);
  if (!target) throw new AppError('INVALID_TARGET', 'Tek bir içerik seç.', 400);
  await enforceRateLimit(RATE_LIMITS.report, actor.userId);
  await assertReportable(actor, target.type, target.id);

  const column = REPORT_TARGET_COLUMN[target.type];
  const existing = await db.report.findFirst({
    where: { reporterId: actor.userId, [column]: target.id, status: { in: [...ACTIVE_REPORT_STATUSES] } },
    select: { id: true },
  });
  if (existing) throw DUPLICATE();
  try {
    const report = await db.report.create({
      data: { universityId: actor.universityId, reporterId: actor.userId, reason: data.reason, [column]: target.id },
      select: { id: true, status: true },
    });
    return { id: report.id, status: report.status };
  } catch (error) {
    // The partial unique index is the authority when two identical reports race.
    if (isUniqueViolation(error)) throw DUPLICATE();
    throw error;
  }
}

// ---- Blocks (unchanged behaviour) ------------------------------------------------------------------------

export type BlockedUserDTO = { id: string; displayName: string };

export async function listBlocks(a: BlockActor): Promise<{ items: BlockedUserDTO[] }> {
  const rows = await db.block.findMany({
    where: { blockerId: a.userId, blocked: { profile: { universityId: a.universityId } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 200,
    select: { blockedId: true, blocked: { select: { profile: { select: { displayName: true } } } } },
  });
  return {
    items: rows.map((row) => ({
      id: row.blockedId,
      displayName: row.blocked.profile?.displayName ?? 'Kampüs üyesi',
    })),
  };
}

export async function setBlock(a: BlockActor, userId: string, blocked: boolean) {
  if (userId === a.userId) throw new AppError('INVALID_BLOCK', 'Kendini engelleyemezsin.');
  const target = await db.profile.findFirst({ where: { userId, universityId: a.universityId }, select: { id: true } });
  if (!target) throw new AppError('NOT_FOUND', 'Kullanıcı bulunamadı.', 404);
  if (blocked) {
    await db.block.upsert({
      where: { blockerId_blockedId: { blockerId: a.userId, blockedId: userId } },
      create: { blockerId: a.userId, blockedId: userId },
      update: {},
    });
  } else {
    await db.block.deleteMany({ where: { blockerId: a.userId, blockedId: userId } });
  }
  return { blocked };
}

// ---- Reviewing reports (MODERATOR+) ----------------------------------------------------------------------

export type ConversationReviewMessageDTO = {
  id: string;
  body: string;
  createdAt: string;
  sender: { id: string; displayName: string };
};

export type ReviewReportResultDTO = {
  ok: true;
  status: ReportStatusValue;
  /** Present only for VIEW_CONVERSATION, and only in that response: never stored on the server or shared between reports. */
  messages?: ConversationReviewMessageDTO[];
};

type LockedReport = Awaited<ReturnType<typeof loadReport>>;

async function loadReport(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  // Row lock: two moderators closing the same report serialize; the second one sees the terminal status.
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT r."id" FROM "Report" r WHERE r."id" = ${id} AND r."universityId" = ${actor.universityId} FOR UPDATE
  `;
  if (locked.length !== 1) throw new AppError('NOT_FOUND', 'Rapor bulunamadı.', 404);
  const report = await tx.report.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      status: true,
      assigneeId: true,
      reporterId: true,
      listingId: true,
      conversationId: true,
      topicId: true,
      postId: true,
      targetUserId: true,
    },
  });
  return report;
}

function assertOpenForWork(status: ReportStatusValue) {
  if (isTerminalReportStatus(status)) {
    throw new AppError('REPORT_CLOSED', 'Bu rapor kapatıldı ve yeniden işlenemez.', 409);
  }
}

/** Who a WARN_USER action addresses for a given report target. */
async function warningRecipients(tx: Prisma.TransactionClient, report: NonNullable<LockedReport>): Promise<string[]> {
  if (report.targetUserId) return [report.targetUserId];
  if (report.listingId) {
    const listing = await tx.listing.findUnique({ where: { id: report.listingId }, select: { sellerId: true } });
    return listing ? [listing.sellerId] : [];
  }
  if (report.topicId) {
    const topic = await tx.forumTopic.findUnique({ where: { id: report.topicId }, select: { authorId: true } });
    return topic ? [topic.authorId] : [];
  }
  if (report.postId) {
    const post = await tx.forumPost.findUnique({ where: { id: report.postId }, select: { authorId: true } });
    return post ? [post.authorId] : [];
  }
  if (report.conversationId) {
    const members = await tx.conversationMember.findMany({
      where: { conversationId: report.conversationId, userId: { not: report.reporterId } },
      select: { userId: true },
    });
    return members.map((member) => member.userId);
  }
  return [];
}

const ACTION_TO_MODERATION: Partial<Record<ReportReviewAction, 'HIDE_LISTING' | 'RESOLVE_REPORT' | 'DISMISS_REPORT' | 'VIEW_CONVERSATION' | 'HIDE_TOPIC' | 'HIDE_POST' | 'WARN_USER'>> = {
  RESOLVE_REPORT: 'RESOLVE_REPORT',
  DISMISS_REPORT: 'DISMISS_REPORT',
  VIEW_CONVERSATION: 'VIEW_CONVERSATION',
  HIDE_LISTING: 'HIDE_LISTING',
  HIDE_TOPIC: 'HIDE_TOPIC',
  HIDE_POST: 'HIDE_POST',
  WARN_USER: 'WARN_USER',
};

/**
 * One transition of the report state machine (OPEN/IN_REVIEW -> IN_REVIEW/RESOLVED/DISMISSED). Terminal
 * reports answer 409 REPORT_CLOSED. Every action leaves an AuditLog row, and (except START_REVIEW) a
 * ModerationAction bound to the report, in the same transaction as the state change.
 */
export async function reviewReport(actor: Actor, id: string, input: unknown): Promise<ReviewReportResultDTO> {
  assertModerator(actor);
  const { action, reason } = reviewReportSchema.parse(input);

  // Forum content is hidden by Paket B's own transaction; check the report first so a closed report is
  // rejected before any content changes, then record the report outcome below.
  if (action === 'HIDE_TOPIC' || action === 'HIDE_POST') {
    const preview = await db.report.findFirst({
      where: { id, universityId: actor.universityId },
      select: { status: true, topicId: true, postId: true },
    });
    if (!preview) throw new AppError('NOT_FOUND', 'Rapor bulunamadı.', 404);
    assertOpenForWork(preview.status);
    if (action === 'HIDE_TOPIC') {
      if (!preview.topicId) throw new AppError('INVALID_ACTION', 'Bu rapor bir forum konusuna ait değil.', 400);
      await hideTopic(actor, preview.topicId, { reason }, { reportId: id });
    } else {
      if (!preview.postId) throw new AppError('INVALID_ACTION', 'Bu rapor bir forum yanıtına ait değil.', 400);
      await hidePost(actor, preview.postId, { reason }, { reportId: id });
    }
  }

  const deletedStorageKeys: string[] = [];
  const deletedFileStorageKeys: string[] = [];

  const result = await db.$transaction(async (tx): Promise<ReviewReportResultDTO> => {
    const report = await loadReport(tx, actor, id);
    assertOpenForWork(report.status);
    const target = reportTargetOf(report);
    if (!target) throw new AppError('INVALID_REPORT', 'Raporun hedefi bulunamadı.', 409);
    if (!REPORT_ACTIONS_BY_TARGET[target.type].includes(action)) {
      throw new AppError('INVALID_ACTION', 'Bu işlem bu tür rapor için geçerli değil.', 400);
    }

    const nextStatus = statusAfterAction(action) ?? report.status;
    if (nextStatus !== report.status && !canTransitionReport(report.status, nextStatus)) {
      throw new AppError('INVALID_TRANSITION', 'Rapor bu duruma geçirilemez.', 409);
    }
    if (action === 'START_REVIEW' && report.status !== 'OPEN') {
      throw new AppError('INVALID_TRANSITION', 'Rapor zaten incelemede.', 409);
    }

    let messages: ConversationReviewMessageDTO[] | undefined;
    const auditMeta: Record<string, string | number | boolean | null> = { reportId: report.id, targetType: target.type };

    switch (action) {
      case 'HIDE_LISTING':
        await applyListingModeration(tx, actor, target.id, 'HIDE', reason, {
          reportId: report.id,
          allowNoop: true,
          deletedStorageKeys,
          deletedFileStorageKeys,
        });
        break;
      case 'VIEW_CONVERSATION': {
        const rows = await tx.message.findMany({
          where: { conversationId: target.id, conversation: { listing: { universityId: actor.universityId } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 100,
          select: {
            id: true,
            body: true,
            createdAt: true,
            sender: { select: { id: true, name: true, profile: { select: { displayName: true } } } },
          },
        });
        messages = rows.reverse().map((row) => ({
          id: row.id,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
          sender: { id: row.sender.id, displayName: row.sender.profile?.displayName ?? row.sender.name },
        }));
        auditMeta.messageCount = messages.length;
        break;
      }
      case 'WARN_USER': {
        const recipients = (await warningRecipients(tx, report)).filter((userId) => userId !== actor.userId);
        for (const userId of recipients) {
          await createNotification(tx, {
            userId,
            type: 'SYSTEM',
            title: 'Topluluk kuralları hatırlatması',
            body: 'Bildirilen bir içerik incelendi. Kampüs topluluğu kurallarına uygun davranmanı rica ederiz.',
            href: '/bildirimler',
          });
        }
        auditMeta.recipients = recipients.length;
        break;
      }
      default:
        break;
    }

    const assigneeId = action === 'START_REVIEW' ? (report.assigneeId ?? actor.userId) : report.assigneeId;
    if (nextStatus !== report.status || assigneeId !== report.assigneeId) {
      await tx.report.update({ where: { id: report.id }, data: { status: nextStatus, assigneeId } });
    }

    // HIDE_TOPIC/HIDE_POST: the forum module already wrote the report-bound ModerationAction.
    const moderationAction = action === 'HIDE_TOPIC' || action === 'HIDE_POST' ? undefined : ACTION_TO_MODERATION[action];
    if (moderationAction) {
      await tx.moderationAction.create({
        data: { moderatorId: actor.userId, reportId: report.id, action: moderationAction, reason },
      });
    }

    // HIDE_LISTING already wrote its own LISTING audit row (and HIDE_TOPIC/HIDE_POST are audited by the
    // forum module); the report-level outcome is always recorded here.
    const reportAudit =
      action === 'START_REVIEW' || action === 'DISMISS_REPORT' || action === 'VIEW_CONVERSATION' || action === 'WARN_USER'
        ? action
        : 'RESOLVE_REPORT';
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: reportAudit,
      targetType: action === 'VIEW_CONVERSATION' ? 'CONVERSATION' : 'REPORT',
      targetId: action === 'VIEW_CONVERSATION' ? target.id : report.id,
      reason,
      meta: { ...auditMeta, via: action, from: report.status, to: nextStatus },
    });

    return { ok: true, status: nextStatus, ...(messages ? { messages } : {}) };
  });

  if (deletedStorageKeys.length > 0) {
    await Promise.all(deletedStorageKeys.map((key) => discardStoredListingImage(key)));
  }
  if (deletedFileStorageKeys.length > 0) {
    await Promise.all(deletedFileStorageKeys.map((key) => discardStoredListingFile(key)));
  }

  return result;
}
