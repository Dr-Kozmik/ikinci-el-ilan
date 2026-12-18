import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';

vi.mock('@/lib/db', () => ({ db: {}, lockListing: vi.fn() }));

import {
  decideListingDeletion,
  LISTING_IN_DELIVERY_MESSAGE,
  type ListingDeletionFacts,
} from '@/features/listings/deletion-policy';
import { listingVisibleTo, ownedListingWhere } from '@/features/listings/access';
import { visibleMessagesWhere, visibleOffersWhere } from '@/features/conversations/access';
import { USER_EVENT_TYPES, userEventTypeSchema } from '@/features/events/contracts';
import { AUDIT_ACTIONS } from '@/lib/audit';
import { AUDIT_ACTION_LABEL } from '@/features/admin/moderation-ui';
import { ADMIN_LISTING_STATUSES } from '@/features/admin/contracts';
import { RATE_LIMITS } from '@/lib/rate-limit';

const none: ListingDeletionFacts = {
  status: 'DRAFT',
  acceptedOfferId: null,
  conversations: 0,
  offers: 0,
  reports: 0,
  submissions: 0,
};

const actor: Actor = { id: 'u1', userId: 'u1', universityId: 'uni', role: 'USER', displayName: 'A**** B****' };

describe('listing deletion policy (ADR-019)', () => {
  it('hard deletes a listing nothing references', () => {
    expect(decideListingDeletion(none)).toBe('HARD');
    expect(decideListingDeletion({ ...none, status: 'ARCHIVED' })).toBe('HARD');
  });

  it.each([
    ['conversations', { conversations: 1 }],
    ['offers', { offers: 2 }],
    ['reports', { reports: 1 }],
    ['moderation submissions', { submissions: 1 }],
  ])('soft deletes when %s reference the listing', (_label, extra) => {
    expect(decideListingDeletion({ ...none, status: 'ACTIVE', ...extra })).toBe('SOFT');
  });

  it('blocks deletion while an agreement is in progress (ACTIVE or RESERVED with an accepted request)', () => {
    expect(decideListingDeletion({ ...none, status: 'RESERVED', acceptedOfferId: 'o1', offers: 1 })).toBe('BLOCKED');
    expect(decideListingDeletion({ ...none, status: 'ACTIVE', acceptedOfferId: 'o1', offers: 1 })).toBe('BLOCKED');
    expect(LISTING_IN_DELIVERY_MESSAGE).toContain('Teslim süreci devam eden ilan silinemez');
  });

  it('allows deleting a completed handover (SOLD keeps its accepted request as history)', () => {
    expect(decideListingDeletion({ ...none, status: 'SOLD', acceptedOfferId: 'o1', offers: 1, conversations: 1 })).toBe('SOFT');
  });

  it.each(['PENDING', 'REJECTED', 'HIDDEN'])('allows deleting %s-state listings with history', (status) => {
    expect(decideListingDeletion({ ...none, status, submissions: 1 })).toBe('SOFT');
  });
});

describe('deleted listings are gone for members but readable by staff', () => {
  it('the owner no longer reaches a DELETED listing through owner lookups or reads', () => {
    expect(ownedListingWhere(actor, 'l1')).toEqual({
      id: 'l1',
      universityId: 'uni',
      sellerId: 'u1',
      status: { not: 'DELETED' },
    });
    expect(JSON.stringify(listingVisibleTo(actor))).toContain('"not":"DELETED"');
  });

  it('staff keep campus-wide read access and can filter deleted listings', () => {
    expect(listingVisibleTo({ ...actor, role: 'MODERATOR' })).toEqual({ universityId: 'uni' });
    expect(ADMIN_LISTING_STATUSES).toContain('DELETED');
  });

  it('owner deletion is audited with a label', () => {
    expect(AUDIT_ACTIONS).toContain('OWNER_DELETE_LISTING');
    expect(AUDIT_ACTION_LABEL.OWNER_DELETE_LISTING).toBeTruthy();
  });
});

describe('conversation delete-for-me filters (ADR-019)', () => {
  it('does not filter anything for a member who never cleared', () => {
    expect(visibleMessagesWhere(null)).toEqual({});
    expect(visibleOffersWhere(undefined)).toEqual({});
  });

  it('hides messages up to clearedAt and keeps open requests visible', () => {
    const clearedAt = new Date('2026-12-17T10:00:00.000Z');
    expect(visibleMessagesWhere(clearedAt)).toEqual({ createdAt: { gt: clearedAt } });
    expect(visibleOffersWhere(clearedAt)).toEqual({
      OR: [{ createdAt: { gt: clearedAt } }, { status: { in: ['PENDING', 'ACCEPTED'] } }],
    });
  });

  it('announces clearing to the member as a realtime event type', () => {
    expect(USER_EVENT_TYPES).toContain('conversation.cleared');
    expect(userEventTypeSchema.safeParse('conversation.cleared').success).toBe(true);
  });

  it('both deletions use the shared rate limiter', () => {
    expect(RATE_LIMITS.listingDelete.purpose).toBe('listing:delete');
    expect(RATE_LIMITS.conversationClear.purpose).toBe('conversation:clear');
  });
});
