import { describe, expect, it } from 'vitest';
import { banExpiry, isBanActive } from '@/features/admin/rules';
import { banUserSchema, canActOnUser, canBanForDuration, listAdminReportsQuerySchema } from '@/features/admin/contracts';
import { REPORT_ACTIONS_BY_TARGET, canTransitionReport, statusAfterAction } from '@/features/moderation/contracts';

const now = new Date('2026-12-06T12:00:00Z');

describe('ban rules', () => {
  it('computes the end of a temporary ban and none for a permanent one', () => {
    expect(banExpiry(3, now)?.toISOString()).toBe('2026-12-09T12:00:00.000Z');
    expect(banExpiry(null, now)).toBeNull();
  });

  it('is active until bannedUntil passes', () => {
    expect(isBanActive({ banned: false, bannedUntil: null }, now)).toBe(false);
    expect(isBanActive({ banned: true, bannedUntil: null }, now)).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date('2026-12-06T12:00:01Z') }, now)).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date('2026-12-06T12:00:00Z') }, now)).toBe(false);
  });

  it('matches the role matrix', () => {
    expect(canBanForDuration('MODERATOR', 7)).toBe(true);
    expect(canBanForDuration('MODERATOR', 8)).toBe(false);
    expect(canBanForDuration('MODERATOR', null)).toBe(false);
    expect(canBanForDuration('ADMIN', null)).toBe(true);
    expect(canBanForDuration('USER', 1)).toBe(false);
    expect(canActOnUser({ id: 'a', role: 'ADMIN' }, { id: 'a', role: 'ADMIN' })).toBe(false);
    expect(canActOnUser({ id: 'a', role: 'MODERATOR' }, { id: 'b', role: 'MODERATOR' })).toBe(false);
    expect(canActOnUser({ id: 'a', role: 'ADMIN' }, { id: 'b', role: 'MODERATOR' })).toBe(true);
    expect(banUserSchema.safeParse({ reason: 'kısa', durationDays: 1 }).success).toBe(false);
  });
});

describe('report workflow', () => {
  it('never reopens terminal reports and routes actions per target type', () => {
    expect(canTransitionReport('RESOLVED', 'OPEN')).toBe(false);
    expect(canTransitionReport('DISMISSED', 'IN_REVIEW')).toBe(false);
    expect(canTransitionReport('OPEN', 'IN_REVIEW')).toBe(true);
    expect(canTransitionReport('IN_REVIEW', 'OPEN')).toBe(true);
    expect(statusAfterAction('VIEW_CONVERSATION')).toBeNull();
    expect(REPORT_ACTIONS_BY_TARGET.CONVERSATION).toContain('VIEW_CONVERSATION');
    expect(REPORT_ACTIONS_BY_TARGET.LISTING).not.toContain('VIEW_CONVERSATION');
  });

  it('defaults the queue to active reports and rejects unknown filters', () => {
    expect(listAdminReportsQuerySchema.parse({}).status).toBe('ACTIVE');
    expect(listAdminReportsQuerySchema.safeParse({ status: 'WHATEVER' }).success).toBe(false);
    expect(listAdminReportsQuerySchema.safeParse({ extra: '1' }).success).toBe(false);
  });
});
