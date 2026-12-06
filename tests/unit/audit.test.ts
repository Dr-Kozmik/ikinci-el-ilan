import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@/generated/prisma/client';
import { AUDIT_ACTIONS, AUDIT_META_MAX_BYTES, AUDIT_REASON_MAX, writeAudit } from '@/lib/audit';

function fakeTx() {
  const calls: { data: Record<string, unknown>; select: { id: true } }[] = [];
  const create = vi.fn(async (args: (typeof calls)[number]) => {
    calls.push(args);
    return { id: 'audit-1' };
  });
  return { tx: { auditLog: { create } } as unknown as Prisma.TransactionClient, create };
}

const base = {
  universityId: 'campus-1',
  actorId: 'mod-1',
  action: 'HIDE_LISTING',
  targetType: 'LISTING',
  targetId: 'listing-1',
} as const;

describe('writeAudit', () => {
  it('writes through the supplied transaction client and returns the id', async () => {
    const { tx, create } = fakeTx();
    await expect(writeAudit(tx, { ...base, reason: '  Uygunsuz içerik bildirimi  ', meta: { reportId: 'r1' } })).resolves.toEqual({ id: 'audit-1' });
    expect(create).toHaveBeenCalledWith({
      data: {
        universityId: 'campus-1',
        actorId: 'mod-1',
        action: 'HIDE_LISTING',
        targetType: 'LISTING',
        targetId: 'listing-1',
        reason: 'Uygunsuz içerik bildirimi',
        meta: { reportId: 'r1' },
      },
      select: { id: true },
    });
  });

  it('defaults meta to an empty object and blank reason to null; allows a null actor (CLI)', async () => {
    const { tx, create } = fakeTx();
    await writeAudit(tx, { ...base, actorId: null, reason: '   ' });
    expect(create.mock.calls[0][0].data).toMatchObject({ actorId: null, reason: null, meta: {} });
  });

  it('rejects missing identifiers and oversized payloads before touching the database', async () => {
    const { tx, create } = fakeTx();
    await expect(writeAudit(tx, { ...base, universityId: '' })).rejects.toThrow(RangeError);
    await expect(writeAudit(tx, { ...base, targetId: '' })).rejects.toThrow(RangeError);
    await expect(writeAudit(tx, { ...base, reason: 'x'.repeat(AUDIT_REASON_MAX + 1) })).rejects.toThrow(/reason/);
    await expect(writeAudit(tx, { ...base, meta: { blob: 'x'.repeat(AUDIT_META_MAX_BYTES) } })).rejects.toThrow(/meta/);
    expect(create).not.toHaveBeenCalled();
  });

  it('propagates database errors so the surrounding transaction rolls back', async () => {
    const tx = { auditLog: { create: vi.fn().mockRejectedValue(new Error('db down')) } } as unknown as Prisma.TransactionClient;
    await expect(writeAudit(tx, base)).rejects.toThrow('db down');
  });

  it('covers every ModerationActionType value so report actions can always be audited', () => {
    for (const action of ['HIDE_LISTING', 'BAN_USER', 'DISMISS_REPORT', 'RESOLVE_REPORT', 'VIEW_CONVERSATION', 'HIDE_TOPIC',
      'LOCK_TOPIC', 'UNLOCK_TOPIC', 'PIN_TOPIC', 'HIDE_POST', 'RESTORE_CONTENT', 'UNBAN_USER', 'RESTORE_LISTING',
      'WARN_USER', 'CHANGE_ROLE', 'MANAGE_CATEGORY']) {
      expect(AUDIT_ACTIONS).toContain(action);
    }
  });
});
