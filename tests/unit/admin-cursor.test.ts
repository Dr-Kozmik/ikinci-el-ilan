import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, keysetWhere, pageOf } from '@/features/admin/cursor';

describe('admin keyset cursor', () => {
  it('round-trips and stays inside the contract alphabet', () => {
    const boundary = { createdAt: new Date('2026-12-06T10:00:00.123Z'), id: 'cabc_123-X' };
    const cursor = encodeCursor(boundary);
    expect(cursor).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(decodeCursor(cursor)).toEqual(boundary);
  });

  it('treats a missing cursor as the first page and rejects garbage with a 400 AppError', () => {
    expect(decodeCursor(undefined)).toBeNull();
    for (const bad of ['!!!', Buffer.from('nocolon').toString('base64url'), Buffer.from('abc:id').toString('base64url'), Buffer.from('5:').toString('base64url')]) {
      expect(() => decodeCursor(bad)).toThrow(expect.objectContaining({ code: 'INVALID_CURSOR', status: 400 }));
    }
  });

  it('continues after the boundary in the requested direction', () => {
    const boundary = { createdAt: new Date(1000), id: 'b' };
    expect(keysetWhere(null, 'asc')).toEqual({});
    expect(keysetWhere(boundary, 'desc')).toEqual({ OR: [{ createdAt: { lt: boundary.createdAt } }, { createdAt: boundary.createdAt, id: { lt: 'b' } }] });
    expect(keysetWhere(boundary, 'asc')).toEqual({ OR: [{ createdAt: { gt: boundary.createdAt } }, { createdAt: boundary.createdAt, id: { gt: 'b' } }] });
  });

  it('pages by fetching limit + 1 rows', () => {
    const rows = [1, 2, 3].map((n) => ({ createdAt: new Date(n * 1000), id: `r${n}` }));
    const first = pageOf(rows, 2);
    expect(first.page).toHaveLength(2);
    expect(decodeCursor(first.nextCursor!)).toEqual(rows[1]);
    expect(pageOf(rows.slice(0, 2), 2).nextCursor).toBeNull();
  });
});
