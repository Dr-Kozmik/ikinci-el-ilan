import { describe, expect, it } from 'vitest';
import { isWithinEditWindow } from '@/features/forum/contracts';
import { decodeCursor, encodeCursor, cursorId } from '@/features/forum/cursor';
import {
  contentVisibility,
  escapeLike,
  foldForSearch,
  mentionsContactDetails,
  postPermissions,
  searchSnippet,
  searchTerms,
  topicPermissions,
  type ForumViewer,
} from '@/features/forum/policy';
import { z } from 'zod';

const member: ForumViewer = { userId: 'u1', moderator: false, blockedIds: new Set(['bad']) };
const mod: ForumViewer = { userId: 'm1', moderator: true, blockedIds: new Set(['bad']) };

describe('contentVisibility', () => {
  it('shows open content and placeholders for hidden, deleted and blocked', () => {
    expect(contentVisibility('OPEN', 'u2', member)).toEqual({ state: 'VISIBLE', canSee: true });
    expect(contentVisibility('LOCKED', 'u2', member).canSee).toBe(true);
    expect(contentVisibility('HIDDEN', 'u2', member)).toEqual({ state: 'HIDDEN', canSee: false });
    expect(contentVisibility('HIDDEN', 'u1', member).canSee).toBe(false);
    expect(contentVisibility('DELETED', 'u2', member)).toEqual({ state: 'DELETED', canSee: false });
    expect(contentVisibility('VISIBLE', 'bad', member)).toEqual({ state: 'BLOCKED', canSee: false });
  });
  it('lets moderators read everything with the real state', () => {
    expect(contentVisibility('HIDDEN', 'u2', mod)).toEqual({ state: 'HIDDEN', canSee: true });
    expect(contentVisibility('VISIBLE', 'bad', mod)).toEqual({ state: 'VISIBLE', canSee: true });
  });
});

describe('permissions matrix', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  const fresh = new Date('2026-12-06T11:50:00Z');
  const old = new Date('2026-12-06T11:30:00Z');
  it('author edits only inside the 15 minute window of an open topic', () => {
    expect(topicPermissions({ status: 'OPEN', authorId: 'u1', createdAt: fresh }, member, now).edit).toBe(true);
    expect(topicPermissions({ status: 'OPEN', authorId: 'u1', createdAt: old }, member, now).edit).toBe(false);
    expect(topicPermissions({ status: 'LOCKED', authorId: 'u1', createdAt: fresh }, member, now).edit).toBe(false);
    expect(topicPermissions({ status: 'OPEN', authorId: 'u2', createdAt: fresh }, member, now).edit).toBe(false);
  });
  it('replies: locked topics only for moderators; report: not for the author', () => {
    const locked = { status: 'LOCKED' as const, authorId: 'u2', createdAt: old };
    expect(topicPermissions(locked, member, now).reply).toBe(false);
    expect(topicPermissions(locked, mod, now).reply).toBe(true);
    expect(topicPermissions({ ...locked, authorId: 'u1' }, member, now).report).toBe(false);
    expect(topicPermissions(locked, member, now).report).toBe(true);
    expect(topicPermissions(locked, member, now).moderate).toBe(false);
  });
  it('post permissions follow status and the edit window', () => {
    const post = { status: 'VISIBLE' as const, authorId: 'u1', createdAt: fresh };
    expect(postPermissions(post, 'OPEN', member, now)).toMatchObject({ edit: true, delete: true, report: false });
    expect(postPermissions({ ...post, createdAt: old }, 'OPEN', member, now).edit).toBe(false);
    expect(postPermissions({ ...post, status: 'HIDDEN' }, 'OPEN', member, now).delete).toBe(false);
    expect(postPermissions({ ...post, authorId: 'u2' }, 'OPEN', member, now).report).toBe(true);
  });
  it('edit window boundary is inclusive at 15 minutes (fake clock)', () => {
    const created = new Date('2026-12-06T10:00:00Z');
    expect(isWithinEditWindow(created, new Date('2026-12-06T10:15:00Z'))).toBe(true);
    expect(isWithinEditWindow(created, new Date('2026-12-06T10:15:01Z'))).toBe(false);
  });
});

describe('search helpers', () => {
  it('folds Turkish letters like kampus_fold', () => {
    expect(foldForSearch('İSTANBUL ışık ŞĞÜÖÇ')).toBe('istanbul isik sguoc');
    expect(foldForSearch('Termodinamik')).toBe('termodinamik');
  });
  it('builds terms and escapes LIKE wildcards', () => {
    expect(searchTerms('  ders  a notları ders ')).toEqual(['ders', 'notları']);
    expect(searchTerms('x')).toEqual([]);
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
  it('snippets stay short and centre on the match', () => {
    const text = `${'a'.repeat(300)} Çalışma ${'b'.repeat(300)}`;
    const snippet = searchSnippet(text, ['calisma']);
    expect(snippet.length).toBeLessThanOrEqual(170);
    expect(snippet).toContain('Çalışma');
  });
  it('detects contact details without blocking anything', () => {
    expect(mentionsContactDetails('bana ali@ogr.akdeniz.edu.tr yaz')).toBe(true);
    expect(mentionsContactDetails('0532 123 45 67')).toBe(true);
    expect(mentionsContactDetails('Matematik 1 notları')).toBe(false);
  });
});

describe('cursors', () => {
  const shape = z.object({ id: cursorId });
  it('round-trips and rejects foreign scopes and garbage', () => {
    const cursor = encodeCursor('a', { id: 'x1' });
    expect(decodeCursor('a', cursor, shape)).toMatchObject({ id: 'x1' });
    expect(() => decodeCursor('b', cursor, shape)).toThrow();
    expect(() => decodeCursor('a', 'not-a-cursor!', shape)).toThrow();
    expect(decodeCursor('a', undefined, shape)).toBeNull();
  });
});
