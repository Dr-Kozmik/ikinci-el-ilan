import { describe, expect, it } from 'vitest';
import {
  MODERATOR_MAX_BAN_DAYS,
  banUserSchema,
  canActOnUser,
  canBanForDuration,
  changeRoleSchema,
  createDeletionRequestSchema,
  listAdminReportsQuerySchema,
  listAdminUsersQuerySchema,
  listAuditLogQuerySchema,
  listDeletionRequestsQuerySchema,
  resolveDeletionRequestSchema,
  warnUserSchema,
} from '@/features/admin/contracts';

const reason = 'Topluluk kurallarının ihlali nedeniyle.';

describe('queue and list queries', () => {
  it('default to the active report queue and a page of 25', () => {
    expect(listAdminReportsQuerySchema.parse({})).toEqual({ status: 'ACTIVE', limit: 25 });
    expect(listAdminReportsQuerySchema.parse({ status: 'IN_REVIEW', targetType: 'FORUM_POST', assignee: 'me', limit: '100' })).toMatchObject({ limit: 100 });
    expect(listAdminReportsQuerySchema.safeParse({ status: 'ALL' }).success).toBe(false);
    expect(listAdminReportsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('user search normalizes blanks and parses boolean strings', () => {
    expect(listAdminUsersQuerySchema.parse({ q: '  ', banned: 'true' })).toMatchObject({ q: undefined, banned: true });
    expect(listAdminUsersQuerySchema.parse({ q: ' ayşe  demir ' }).q).toBe('ayşe demir');
    expect(listAdminUsersQuerySchema.safeParse({ role: 'OWNER' }).success).toBe(false);
  });

  it('audit filter accepts ISO dates only; deletion queue defaults to OPEN', () => {
    expect(listAuditLogQuerySchema.safeParse({ from: '2026-12-01T00:00:00Z' }).success).toBe(true);
    expect(listAuditLogQuerySchema.safeParse({ from: 'yesterday' }).success).toBe(false);
    expect(listDeletionRequestsQuerySchema.parse({}).status).toBe('OPEN');
  });
});

describe('ban rules (role matrix)', () => {
  it('moderators ban for at most 7 days and never permanently; admins may do both', () => {
    expect(canBanForDuration('MODERATOR', 1)).toBe(true);
    expect(canBanForDuration('MODERATOR', MODERATOR_MAX_BAN_DAYS)).toBe(true);
    expect(canBanForDuration('MODERATOR', MODERATOR_MAX_BAN_DAYS + 1)).toBe(false);
    expect(canBanForDuration('MODERATOR', null)).toBe(false);
    expect(canBanForDuration('ADMIN', null)).toBe(true);
    expect(canBanForDuration('ADMIN', 365)).toBe(true);
    expect(canBanForDuration('USER', 1)).toBe(false);
  });

  it('input schema requires a reason and a bounded duration', () => {
    expect(banUserSchema.safeParse({ reason, durationDays: 3 }).success).toBe(true);
    expect(banUserSchema.safeParse({ reason, durationDays: null }).success).toBe(true);
    expect(banUserSchema.safeParse({ reason, durationDays: 0 }).success).toBe(false);
    expect(banUserSchema.safeParse({ reason, durationDays: 366 }).success).toBe(false);
    expect(banUserSchema.safeParse({ reason, durationDays: 2.5 }).success).toBe(false);
    expect(banUserSchema.safeParse({ durationDays: 3 }).success).toBe(false);
  });

  it('nobody acts on themselves or on an equal or higher role', () => {
    const admin = { id: 'a1', role: 'ADMIN' } as const;
    const mod = { id: 'm1', role: 'MODERATOR' } as const;
    const user = { id: 'u1', role: 'USER' } as const;
    expect(canActOnUser(admin, user)).toBe(true);
    expect(canActOnUser(admin, mod)).toBe(true);
    expect(canActOnUser(mod, user)).toBe(true);
    expect(canActOnUser(mod, { id: 'm2', role: 'MODERATOR' })).toBe(false);
    expect(canActOnUser(mod, admin)).toBe(false);
    expect(canActOnUser(admin, { id: 'a2', role: 'ADMIN' })).toBe(false);
    expect(canActOnUser(admin, admin)).toBe(false);
    expect(canActOnUser(user, user)).toBe(false);
  });
});

describe('other admin inputs', () => {
  it('role change and warnings validate', () => {
    expect(changeRoleSchema.safeParse({ role: 'MODERATOR', reason }).success).toBe(true);
    expect(changeRoleSchema.safeParse({ role: 'SUPERUSER', reason }).success).toBe(false);
    expect(warnUserSchema.safeParse({ message: 'Lütfen kurallara uy.' }).success).toBe(true);
    expect(warnUserSchema.safeParse({ message: 'kısa' }).success).toBe(false);
  });

  it('deletion request: optional trimmed reason, resolution needs a note', () => {
    expect(createDeletionRequestSchema.parse({})).toEqual({});
    expect(createDeletionRequestSchema.parse({ reason: '   ' })).toEqual({ reason: undefined });
    expect(createDeletionRequestSchema.safeParse({ reason: 'x'.repeat(501) }).success).toBe(false);
    expect(createDeletionRequestSchema.safeParse({ userId: 'someone-else' }).success).toBe(false);
    expect(resolveDeletionRequestSchema.safeParse({ decision: 'DONE', note: reason }).success).toBe(true);
    expect(resolveDeletionRequestSchema.safeParse({ decision: 'OPEN', note: reason }).success).toBe(false);
    expect(resolveDeletionRequestSchema.safeParse({ decision: 'DONE', note: 'kısa' }).success).toBe(false);
  });
});
