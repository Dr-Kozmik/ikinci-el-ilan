import { beforeEach, describe, expect, it, vi } from 'vitest';

const identity = vi.hoisted(() => ({ current: null as null | { userId: string; universityId: string; role: string } }));

vi.mock('@/lib/db', () => ({
  db: { profile: { findFirst: vi.fn(async () => ({ displayName: 'Test Üye' })) } },
}));
vi.mock('@/lib/auth', () => ({
  getVerifiedIdentity: vi.fn(async () => identity.current),
  requireVerifiedIdentity: vi.fn(async () => {
    if (!identity.current) throw Object.assign(new Error('x'), { code: 'UNAUTHORIZED', status: 401 });
    return identity.current;
  }),
}));

import {
  assertAdmin,
  assertModerator,
  getOptionalActor,
  isAdmin,
  isModerator,
  requireAdmin,
  requireModerator,
} from '@/lib/permissions';

const as = (role: string) => (identity.current = { userId: `u-${role}`, universityId: 'campus-1', role });

beforeEach(() => {
  identity.current = null;
});

describe('role predicates', () => {
  it('treats ADMIN as a superset of MODERATOR and USER as neither', () => {
    expect(isModerator({ role: 'USER' })).toBe(false);
    expect(isModerator({ role: 'MODERATOR' })).toBe(true);
    expect(isModerator({ role: 'ADMIN' })).toBe(true);
    expect(isAdmin({ role: 'USER' })).toBe(false);
    expect(isAdmin({ role: 'MODERATOR' })).toBe(false);
    expect(isAdmin({ role: 'ADMIN' })).toBe(true);
  });

  it('assert helpers throw 403 FORBIDDEN', () => {
    expect(() => assertModerator({ role: 'USER' })).toThrowError(expect.objectContaining({ code: 'FORBIDDEN', status: 403 }));
    expect(() => assertAdmin({ role: 'MODERATOR' })).toThrowError(expect.objectContaining({ code: 'FORBIDDEN', status: 403 }));
    expect(() => assertModerator({ role: 'ADMIN' })).not.toThrow();
    expect(() => assertAdmin({ role: 'ADMIN' })).not.toThrow();
  });
});

describe('requireModerator / requireAdmin', () => {
  it('rejects anonymous callers with 401', async () => {
    await expect(requireModerator(new Headers())).rejects.toMatchObject({ status: 401 });
    await expect(requireAdmin(new Headers())).rejects.toMatchObject({ status: 401 });
  });

  it('rejects ordinary members with 403', async () => {
    as('USER');
    await expect(requireModerator(new Headers())).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
    await expect(requireAdmin(new Headers())).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('lets moderators into moderator entry points only', async () => {
    as('MODERATOR');
    await expect(requireModerator(new Headers())).resolves.toMatchObject({ role: 'MODERATOR', id: 'u-MODERATOR' });
    await expect(requireAdmin(new Headers())).rejects.toMatchObject({ status: 403 });
  });

  it('lets admins into both', async () => {
    as('ADMIN');
    await expect(requireModerator(new Headers())).resolves.toMatchObject({ role: 'ADMIN' });
    await expect(requireAdmin(new Headers())).resolves.toMatchObject({ role: 'ADMIN', universityId: 'campus-1' });
  });

  it('getOptionalActor exposes the role on the actor', async () => {
    as('ADMIN');
    expect(await getOptionalActor(new Headers())).toMatchObject({ role: 'ADMIN', displayName: 'Test Üye' });
  });
});
