import 'server-only';
import { writeAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertAdmin, type Actor } from '@/lib/permissions';
import { createNotification } from '@/features/notifications/service';
import {
  listDeletionRequestsQuerySchema,
  resolveDeletionRequestSchema,
  type AdminDeletionRequestPageDTO,
  type ListDeletionRequestsQueryInput,
} from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

const personSelect = { select: { id: true, name: true, profile: { select: { displayName: true } } } } as const;

/** ADMIN only: account deletion / privacy requests of the actor's campus (F-20). Oldest open request first. */
export async function listDeletionRequests(actor: Actor, input: ListDeletionRequestsQueryInput): Promise<AdminDeletionRequestPageDTO> {
  assertAdmin(actor);
  const { status, cursor, limit } = listDeletionRequestsQuerySchema.parse(input);
  const direction = status === 'OPEN' ? 'asc' : 'desc';
  const rows = await db.accountDeletionRequest.findMany({
    where: { status, user: { profile: { universityId: actor.universityId } }, ...keysetWhere(decodeCursor(cursor), direction) },
    orderBy: [{ createdAt: direction }, { id: direction }],
    take: limit + 1,
    select: {
      id: true,
      status: true,
      reason: true,
      createdAt: true,
      resolvedAt: true,
      user: { select: { id: true, email: true, name: true, profile: { select: { displayName: true } } } },
      resolvedBy: personSelect,
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    items: page.map((row) => ({
      id: row.id,
      status: row.status,
      reason: row.reason,
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      user: { id: row.user.id, email: row.user.email, displayName: row.user.profile?.displayName ?? row.user.name },
      resolvedBy: row.resolvedBy
        ? { id: row.resolvedBy.id, displayName: row.resolvedBy.profile?.displayName ?? row.resolvedBy.name }
        : null,
    })),
    nextCursor,
  };
}

/**
 * Records the decision on a request. DONE only means "handled"; erasing the account data stays a manual,
 * audited operator task (ADR-011 item 7). Closed requests answer 409.
 */
export async function resolveDeletionRequest(actor: Actor, id: string, input: unknown) {
  assertAdmin(actor);
  const { decision, note } = resolveDeletionRequestSchema.parse(input);
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT r."id" FROM "AccountDeletionRequest" r
      JOIN "Profile" p ON p."userId" = r."userId"
      WHERE r."id" = ${id} AND p."universityId" = ${actor.universityId}
      FOR UPDATE OF r
    `;
    if (locked.length !== 1) throw new AppError('NOT_FOUND', 'Talep bulunamadı.', 404);
    const request = await tx.accountDeletionRequest.findUniqueOrThrow({ where: { id }, select: { status: true, userId: true } });
    if (request.status !== 'OPEN') throw new AppError('REQUEST_CLOSED', 'Bu talep zaten sonuçlandırıldı.', 409);
    await tx.accountDeletionRequest.update({
      where: { id },
      data: { status: decision, resolvedAt: new Date(), resolvedById: actor.userId },
    });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: decision === 'DONE' ? 'RESOLVE_DELETION_REQUEST' : 'REJECT_DELETION_REQUEST',
      targetType: 'ACCOUNT_DELETION_REQUEST',
      targetId: id,
      reason: note,
      meta: { userId: request.userId, decision },
    });
    if (decision === 'REJECTED') {
      await createNotification(tx, {
        userId: request.userId,
        type: 'SYSTEM',
        title: 'Hesap silme talebin sonuçlandı',
        body: 'Hesap silme talebin kabul edilmedi. Ayrıntı için destek ekibine yazabilirsin.',
        href: '/ayarlar',
      });
    }
    return { id, status: decision };
  });
}
