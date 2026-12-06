import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { assertModerator, type Actor } from '@/lib/permissions';
import { listAuditLogQuerySchema, type AuditLogPageDTO, type ListAuditLogQueryInput } from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

/**
 * Read-only audit trail of the actor's campus. There is deliberately no update, delete or export helper:
 * the table itself rejects UPDATE/DELETE (ADR-011).
 */
export async function listAuditLog(actor: Actor, input: ListAuditLogQueryInput): Promise<AuditLogPageDTO> {
  assertModerator(actor);
  const { action, targetType, actorId, targetId, from, to, cursor, limit } = listAuditLogQuerySchema.parse(input);
  const where: Prisma.AuditLogWhereInput = {
    universityId: actor.universityId,
    ...(action ? { action } : {}),
    ...(targetType ? { targetType } : {}),
    ...(actorId ? { actorId } : {}),
    ...(targetId ? { targetId } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
  };
  const boundary = decodeCursor(cursor);
  const rows = await db.auditLog.findMany({
    where: { AND: [where, keysetWhere(boundary, 'desc')] },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      reason: true,
      meta: true,
      createdAt: true,
      actor: { select: { id: true, name: true, profile: { select: { displayName: true } } } },
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    items: page.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      actor: row.actor ? { id: row.actor.id, displayName: row.actor.profile?.displayName ?? row.actor.name } : null,
      meta: (row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta) ? row.meta : {}) as Record<string, unknown>,
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor,
  };
}
