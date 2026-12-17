import 'server-only';
import type { Prisma } from '@/generated/prisma/client';

/**
 * Append-only admin/moderation audit trail (ADR-011). Always call inside the same transaction as the
 * action it records so both commit or roll back together:
 *
 *   await db.$transaction(async (tx) => {
 *     await tx.listing.update(...);
 *     await writeAudit(tx, { universityId, actorId, action: 'HIDE_LISTING', targetType: 'LISTING', targetId, reason });
 *   });
 *
 * The table rejects UPDATE/DELETE (database trigger), so there is deliberately no update/delete helper.
 */

export const AUDIT_ACTIONS = [
  // Mirrors ModerationActionType
  'HIDE_LISTING',
  'RESTORE_LISTING',
  'BAN_USER',
  'UNBAN_USER',
  'WARN_USER',
  'CHANGE_ROLE',
  'DISMISS_REPORT',
  'RESOLVE_REPORT',
  'VIEW_CONVERSATION',
  'HIDE_TOPIC',
  'LOCK_TOPIC',
  'UNLOCK_TOPIC',
  'PIN_TOPIC',
  'HIDE_POST',
  'RESTORE_CONTENT',
  'MANAGE_CATEGORY',
  // Audit-only actions
  'CREATE_CATEGORY',
  'ASSIGN_REPORT',
  'START_REVIEW',
  'RESOLVE_DELETION_REQUEST',
  'REJECT_DELETION_REQUEST',
  'PROMOTE_ROLE_CLI',
  // Photo moderation (ADR-013)
  'APPROVE_IMAGE',
  'REJECT_IMAGE',
  // Mandatory content moderation (ADR-017)
  'APPROVE_LISTING',
  'REJECT_LISTING',
  'REMOVE_LISTING',
  'APPROVE_TOPIC',
  'REJECT_TOPIC',
  'REMOVE_TOPIC',
  'REMOVE_POST',
  // Owner deletion (ADR-019): a member deletes their own listing that has history (soft delete).
  'OWNER_DELETE_LISTING',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGET_TYPES = [
  'LISTING',
  'CONVERSATION',
  'USER',
  'FORUM_TOPIC',
  'FORUM_POST',
  'FORUM_CATEGORY',
  'REPORT',
  'ACCOUNT_DELETION_REQUEST',
  'LISTING_IMAGE',
  'PROFILE_PHOTO',
] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

export type AuditInput = {
  universityId: string;
  /** `null` only for operator CLI actions (scripts/promote-admin.ts); put `meta.source` in that case. */
  actorId: string | null;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  reason?: string | null;
  /** Small JSON object (before/after values, duration, ...). Never put secrets, e-mail bodies or chat text here. */
  meta?: Record<string, Prisma.InputJsonValue | null>;
};

export const AUDIT_REASON_MAX = 1000;
export const AUDIT_META_MAX_BYTES = 4096;

/** Writes one audit row through the caller's transaction client and returns its id. */
export async function writeAudit(tx: Prisma.TransactionClient, input: AuditInput): Promise<{ id: string }> {
  if (!input.universityId) throw new RangeError('Audit entry needs a universityId.');
  if (!input.targetId) throw new RangeError('Audit entry needs a targetId.');
  const reason = input.reason?.trim() || null;
  if (reason && reason.length > AUDIT_REASON_MAX) throw new RangeError('Audit reason is too long.');
  const meta = input.meta ?? {};
  if (Buffer.byteLength(JSON.stringify(meta), 'utf8') > AUDIT_META_MAX_BYTES) {
    throw new RangeError('Audit meta is too large.');
  }
  return tx.auditLog.create({
    data: {
      universityId: input.universityId,
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason,
      meta,
    },
    select: { id: true },
  });
}
