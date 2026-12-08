import { describe, expect, it } from 'vitest';
import { guestLoginHref } from '@/features/forum/format';
import { contentVisibility, postPermissions, topicPermissions, type ForumViewer } from '@/features/forum/policy';
import { toAuthorDTO } from '@/features/forum/dto';
import { RATE_LIMITS } from '@/lib/rate-limit';

const guest: ForumViewer = { userId: null, guest: true, moderator: false, blockedIds: new Set() };
const member: ForumViewer = { userId: 'u1', moderator: false, blockedIds: new Set() };
const now = new Date('2026-12-06T12:00:00Z');
const fresh = new Date('2026-12-06T11:55:00Z');

describe('forum guest policy (ADR-012)', () => {
  it('reads open and locked content, only placeholders for hidden and deleted', () => {
    expect(contentVisibility('OPEN', 'a', guest)).toEqual({ state: 'VISIBLE', canSee: true });
    expect(contentVisibility('LOCKED', 'a', guest).canSee).toBe(true);
    expect(contentVisibility('HIDDEN', 'a', guest)).toEqual({ state: 'HIDDEN', canSee: false });
    expect(contentVisibility('DELETED', 'a', guest)).toEqual({ state: 'DELETED', canSee: false });
  });

  it('has no capability at all, whoever wrote the content', () => {
    const none = { edit: false, delete: false, reply: false, report: false, moderate: false };
    for (const status of ['OPEN', 'LOCKED'] as const) {
      expect(topicPermissions({ status, authorId: 'a', createdAt: fresh }, guest, now)).toEqual(none);
    }
    expect(postPermissions({ status: 'VISIBLE', authorId: 'a', createdAt: fresh }, 'OPEN', guest, now)).toEqual({
      edit: false,
      delete: false,
      report: false,
      moderate: false,
    });
    // members keep their rights
    expect(topicPermissions({ status: 'OPEN', authorId: 'a', createdAt: fresh }, member, now)).toMatchObject({ reply: true, report: true });
  });

  it('omits the author id for guests and keeps it for members', () => {
    const author = { id: 'user-1', profile: { displayName: 'Ayşe' } };
    expect(toAuthorDTO(author, guest)).toEqual({ displayName: 'Ayşe' });
    expect(toAuthorDTO(author, member)).toEqual({ id: 'user-1', displayName: 'Ayşe' });
    expect(toAuthorDTO(author)).toEqual({ id: 'user-1', displayName: 'Ayşe' });
  });

  it('builds a safe sign-in return link', () => {
    expect(guestLoginHref('/forum/konu/abc')).toBe('/giris?next=%2Fforum%2Fkonu%2Fabc');
    expect(guestLoginHref('https://evil.example/x')).toBe('/giris?next=%2Fkesfet');
  });

  it('reuses the shared anonymous read rule (per minute)', () => {
    expect(RATE_LIMITS.guestRead).toMatchObject({ windowSeconds: 60 });
  });
});
