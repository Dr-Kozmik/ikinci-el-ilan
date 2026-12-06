import 'server-only';
import type { AccountDeletionRequest } from '@/generated/prisma/client';
import {
  createDeletionRequestSchema,
  type AccountDeletionRequestDTO,
} from '@/features/admin/contracts';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';

/**
 * Member-facing side of the account deletion / privacy request (docs/AUDIT-2026-12.md F-20, KVKK).
 * The member only files and reads their own request; the admin queue (Paket C) resolves it.
 * The database allows one OPEN request per user (partial unique index), which also stops duplicate submissions.
 */
function toDto(row: Pick<AccountDeletionRequest, 'id' | 'status' | 'reason' | 'createdAt' | 'resolvedAt'>): AccountDeletionRequestDTO {
  return {
    id: row.id,
    status: row.status,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

const select = { id: true, status: true, reason: true, createdAt: true, resolvedAt: true } as const;

/** Newest request of the member (any status), or null if they never filed one. */
export async function getOwnDeletionRequest(actor: Pick<Actor, 'userId'>): Promise<AccountDeletionRequestDTO | null> {
  const row = await db.accountDeletionRequest.findFirst({
    where: { userId: actor.userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select,
  });
  return row ? toDto(row) : null;
}

export async function createOwnDeletionRequest(
  actor: Pick<Actor, 'userId'>,
  input: unknown,
): Promise<AccountDeletionRequestDTO> {
  const { reason } = createDeletionRequestSchema.parse(input);
  try {
    const row = await db.accountDeletionRequest.create({
      data: { userId: actor.userId, reason: reason ?? null },
      select,
    });
    return toDto(row);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'P2002') {
      throw new AppError('DELETION_REQUEST_OPEN', 'Açık bir silme talebin zaten var.', 409);
    }
    throw error;
  }
}
