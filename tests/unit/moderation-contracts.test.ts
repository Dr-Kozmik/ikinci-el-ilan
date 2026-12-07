import { describe, expect, it } from 'vitest';
import {
  ACTIVE_REPORT_STATUSES,
  REPORT_ACTIONS_BY_TARGET,
  REPORT_REVIEW_ACTIONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  canTransitionReport,
  createReportSchema,
  isTerminalReportStatus,
  reportTargetOf,
  reviewReportSchema,
  statusAfterAction,
} from '@/features/moderation/contracts';

const reason = 'Bu içerik kurallara aykırı görünüyor.';

describe('createReportSchema', () => {
  it('accepts exactly one target of each kind', () => {
    for (const key of ['listingId', 'conversationId', 'targetUserId', 'topicId', 'postId']) {
      expect(createReportSchema.safeParse({ [key]: 'abc_1', reason }).success).toBe(true);
    }
  });

  it('keeps the legacy payload shape valid', () => {
    expect(createReportSchema.safeParse({ listingId: 'l1', reason }).success).toBe(true);
    expect(createReportSchema.safeParse({ conversationId: 'c1', reason }).success).toBe(true);
  });

  it('rejects no target, several targets, short reasons and malformed ids', () => {
    expect(createReportSchema.safeParse({ reason }).success).toBe(false);
    expect(createReportSchema.safeParse({ listingId: 'l1', topicId: 't1', reason }).success).toBe(false);
    expect(createReportSchema.safeParse({ listingId: 'l1', reason: 'kısa' }).success).toBe(false);
    expect(createReportSchema.safeParse({ listingId: 'l 1', reason }).success).toBe(false);
    expect(createReportSchema.safeParse({ listingId: 'l1', reason: 'x'.repeat(1001) }).success).toBe(false);
  });
});

describe('reportTargetOf', () => {
  it('derives the single target and rejects none or several', () => {
    expect(reportTargetOf({ listingId: 'l1' })).toEqual({ type: 'LISTING', id: 'l1' });
    expect(reportTargetOf({ postId: 'p1', listingId: null })).toEqual({ type: 'FORUM_POST', id: 'p1' });
    expect(reportTargetOf({ targetUserId: 'u1' })).toEqual({ type: 'USER', id: 'u1' });
    expect(reportTargetOf({})).toBeNull();
    expect(reportTargetOf({ listingId: 'l1', topicId: 't1' })).toBeNull();
  });
});

describe('status machine', () => {
  it('allows the documented transitions only', () => {
    expect(canTransitionReport('OPEN', 'IN_REVIEW')).toBe(true);
    expect(canTransitionReport('OPEN', 'RESOLVED')).toBe(true);
    expect(canTransitionReport('IN_REVIEW', 'OPEN')).toBe(true);
    expect(canTransitionReport('IN_REVIEW', 'DISMISSED')).toBe(true);
    expect(canTransitionReport('OPEN', 'OPEN')).toBe(false);
  });

  it('never leaves a terminal status', () => {
    for (const from of ['RESOLVED', 'DISMISSED'] as const) {
      expect(isTerminalReportStatus(from)).toBe(true);
      for (const to of REPORT_STATUSES) expect(canTransitionReport(from, to)).toBe(false);
    }
    for (const status of ACTIVE_REPORT_STATUSES) expect(isTerminalReportStatus(status)).toBe(false);
  });

  it('maps review actions to the resulting status', () => {
    expect(statusAfterAction('START_REVIEW')).toBe('IN_REVIEW');
    expect(statusAfterAction('DISMISS_REPORT')).toBe('DISMISSED');
    expect(statusAfterAction('HIDE_LISTING')).toBe('RESOLVED');
    expect(statusAfterAction('RESOLVE_REPORT')).toBe('RESOLVED');
    expect(statusAfterAction('VIEW_CONVERSATION')).toBeNull();
  });

  it('offers conversation viewing only for conversation reports and hiding only for matching targets', () => {
    expect(REPORT_ACTIONS_BY_TARGET.CONVERSATION).toContain('VIEW_CONVERSATION');
    expect(REPORT_ACTIONS_BY_TARGET.LISTING).not.toContain('VIEW_CONVERSATION');
    expect(REPORT_ACTIONS_BY_TARGET.LISTING).toContain('HIDE_LISTING');
    expect(REPORT_ACTIONS_BY_TARGET.FORUM_TOPIC).toContain('HIDE_TOPIC');
    expect(REPORT_ACTIONS_BY_TARGET.FORUM_POST).toContain('HIDE_POST');
    for (const type of REPORT_TARGET_TYPES) {
      for (const action of REPORT_ACTIONS_BY_TARGET[type]) expect(REPORT_REVIEW_ACTIONS).toContain(action);
    }
  });
});

describe('reviewReportSchema', () => {
  it('requires a known action and a reason of 10+ characters', () => {
    expect(reviewReportSchema.safeParse({ action: 'RESOLVE_REPORT', reason }).success).toBe(true);
    expect(reviewReportSchema.safeParse({ action: 'BAN_USER', reason }).success).toBe(false);
    expect(reviewReportSchema.safeParse({ action: 'RESOLVE_REPORT', reason: 'kısa' }).success).toBe(false);
    expect(reviewReportSchema.safeParse({ action: 'RESOLVE_REPORT', reason, status: 'OPEN' }).success).toBe(false);
  });
});
