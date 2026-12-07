import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import {
  ACTIVE_REPORT_STATUSES,
  REPORT_TARGET_COLUMN,
  canTransitionReport,
  isTerminalReportStatus,
  reportTargetOf,
  type ReportTargetType,
} from '@/features/moderation/contracts';
import {
  assignReportSchema,
  listAdminReportsQuerySchema,
  type AdminReportDTO,
  type AdminReportPageDTO,
  type ListAdminReportsQueryInput,
} from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

const person = (user: { id: string; name: string; profile: { displayName: string } | null }) => ({
  id: user.id,
  displayName: user.profile?.displayName ?? user.name,
});
const personSelect = { select: { id: true, name: true, profile: { select: { displayName: true } } } } as const;

const FORUM_EXCERPT = 80;
const excerpt = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > FORUM_EXCERPT ? `${flat.slice(0, FORUM_EXCERPT)}…` : flat;
};

/**
 * Report queue. Active reports are listed oldest first (work the backlog in order); closed ones newest
 * first. Cursor = keyset on (createdAt, id) in the same direction.
 */
export async function listAdminReports(actor: Actor, input: ListAdminReportsQueryInput): Promise<AdminReportPageDTO> {
  assertModerator(actor);
  const { status, targetType, assignee, cursor, limit } = listAdminReportsQuerySchema.parse(input);
  const direction = status === 'ACTIVE' || status === 'OPEN' || status === 'IN_REVIEW' ? 'asc' : 'desc';

  const where: Prisma.ReportWhereInput = {
    universityId: actor.universityId,
    status: status === 'ACTIVE' ? { in: [...ACTIVE_REPORT_STATUSES] } : status,
    ...(targetType ? { [REPORT_TARGET_COLUMN[targetType]]: { not: null } } : {}),
    ...(assignee === 'me' ? { assigneeId: actor.userId } : assignee === 'unassigned' ? { assigneeId: null } : {}),
    ...keysetWhere(decodeCursor(cursor), direction),
  };

  const rows = await db.report.findMany({
    where,
    orderBy: [{ createdAt: direction }, { id: direction }],
    take: limit + 1,
    select: {
      id: true,
      status: true,
      reason: true,
      createdAt: true,
      updatedAt: true,
      listingId: true,
      conversationId: true,
      topicId: true,
      postId: true,
      targetUserId: true,
      reporter: personSelect,
      assignee: personSelect,
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);

  const idsOf = (column: 'listingId' | 'topicId' | 'postId' | 'targetUserId' | 'conversationId') =>
    [...new Set(page.map((row) => row[column]).filter((value): value is string => Boolean(value)))];
  const listingIds = idsOf('listingId');
  const topicIds = idsOf('topicId');
  const postIds = idsOf('postId');
  const userIds = idsOf('targetUserId');
  const conversationIds = idsOf('conversationId');

  const [listings, topics, posts, users, conversations, active] = await Promise.all([
    listingIds.length
      ? db.listing.findMany({ where: { id: { in: listingIds }, universityId: actor.universityId }, select: { id: true, title: true } })
      : [],
    topicIds.length
      ? db.forumTopic.findMany({ where: { id: { in: topicIds }, universityId: actor.universityId }, select: { id: true, title: true } })
      : [],
    postIds.length
      ? db.forumPost.findMany({ where: { id: { in: postIds }, topic: { universityId: actor.universityId } }, select: { id: true, body: true, topicId: true } })
      : [],
    userIds.length ? db.user.findMany({ where: { id: { in: userIds } }, ...personSelect }) : [],
    conversationIds.length
      ? db.conversation.findMany({ where: { id: { in: conversationIds } }, select: { id: true, listing: { select: { title: true } } } })
      : [],
    // Active reports per target, to show how many people reported the same thing.
    page.length
      ? db.report.findMany({
          where: {
            universityId: actor.universityId,
            status: { in: [...ACTIVE_REPORT_STATUSES] },
            OR: [
              ...(listingIds.length ? [{ listingId: { in: listingIds } }] : []),
              ...(topicIds.length ? [{ topicId: { in: topicIds } }] : []),
              ...(postIds.length ? [{ postId: { in: postIds } }] : []),
              ...(userIds.length ? [{ targetUserId: { in: userIds } }] : []),
              ...(conversationIds.length ? [{ conversationId: { in: conversationIds } }] : []),
            ],
          },
          select: { listingId: true, topicId: true, postId: true, targetUserId: true, conversationId: true },
        })
      : [],
  ]);

  const listingTitle = new Map(listings.map((row) => [row.id, row.title]));
  const topicTitle = new Map(topics.map((row) => [row.id, row.title]));
  const postRow = new Map(posts.map((row) => [row.id, row]));
  const userName = new Map(users.map((row) => [row.id, person(row).displayName]));
  const conversationTitle = new Map(conversations.map((row) => [row.id, row.listing.title]));
  const activeCount = new Map<string, number>();
  for (const row of active) {
    const target = reportTargetOf(row);
    if (target) activeCount.set(`${target.type}:${target.id}`, (activeCount.get(`${target.type}:${target.id}`) ?? 0) + 1);
  }

  const items: AdminReportDTO[] = page.map((row) => {
    const target = reportTargetOf(row);
    if (!target) throw new AppError('INVALID_REPORT', 'Raporun hedefi bulunamadı.', 500);
    const { label, href } = describeTarget(target.type, target.id, { listingTitle, topicTitle, postRow, userName, conversationTitle });
    const total = activeCount.get(`${target.type}:${target.id}`) ?? 0;
    const isActive = !isTerminalReportStatus(row.status);
    return {
      id: row.id,
      status: row.status,
      targetType: target.type,
      targetLabel: label,
      targetId: target.id,
      targetHref: href,
      reason: row.reason,
      reporter: person(row.reporter),
      assignee: row.assignee ? person(row.assignee) : null,
      duplicateCount: Math.max(0, total - (isActive ? 1 : 0)),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
  return { items, nextCursor };
}

function describeTarget(
  type: ReportTargetType,
  id: string,
  lookup: {
    listingTitle: Map<string, string>;
    topicTitle: Map<string, string>;
    postRow: Map<string, { id: string; body: string; topicId: string }>;
    userName: Map<string, string>;
    conversationTitle: Map<string, string>;
  },
): { label: string | null; href: string | null } {
  switch (type) {
    case 'LISTING':
      return { label: lookup.listingTitle.get(id) ?? null, href: `/ilan/${id}` };
    case 'FORUM_TOPIC':
      return { label: lookup.topicTitle.get(id) ?? null, href: `/forum/konu/${id}` };
    case 'FORUM_POST': {
      const post = lookup.postRow.get(id);
      return { label: post ? excerpt(post.body) : null, href: post ? `/forum/konu/${post.topicId}#yanit-${id}` : null };
    }
    case 'USER':
      return { label: lookup.userName.get(id) ?? null, href: `/profil/${id}` };
    case 'CONVERSATION':
      return { label: lookup.conversationTitle.get(id) ?? null, href: null };
  }
}

/** Takes a report (`assignToMe: true`) or releases it. Releasing an IN_REVIEW report puts it back to OPEN. */
export async function assignReport(actor: Actor, id: string, input: unknown) {
  assertModerator(actor);
  const { assignToMe } = assignReportSchema.parse(input);
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Report" WHERE "id" = ${id} AND "universityId" = ${actor.universityId} FOR UPDATE
    `;
    if (locked.length !== 1) throw new AppError('NOT_FOUND', 'Rapor bulunamadı.', 404);
    const report = await tx.report.findUniqueOrThrow({ where: { id }, select: { status: true, assigneeId: true } });
    if (isTerminalReportStatus(report.status)) {
      throw new AppError('REPORT_CLOSED', 'Bu rapor kapatıldı ve yeniden işlenemez.', 409);
    }
    const assigneeId = assignToMe ? actor.userId : null;
    const status = !assignToMe && report.status === 'IN_REVIEW' && canTransitionReport('IN_REVIEW', 'OPEN') ? 'OPEN' : report.status;
    await tx.report.update({ where: { id }, data: { assigneeId, status } });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'ASSIGN_REPORT',
      targetType: 'REPORT',
      targetId: id,
      meta: { assigneeId, previousAssigneeId: report.assigneeId, status },
    });
    return { ok: true as const, status, assigneeId };
  });
}
