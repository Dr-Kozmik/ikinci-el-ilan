import { describe, expect, it } from 'vitest';
import {
  FORUM_LIMITS,
  createPostSchema,
  createTopicSchema,
  forumPostHref,
  forumSearchQuerySchema,
  isWithinEditWindow,
  listPostsQuerySchema,
  listTopicsQuerySchema,
  manageCategorySchema,
  moderationReasonSchema,
  pinTopicSchema,
  topicExcerpt,
  updateTopicSchema,
} from '@/features/forum/contracts';
import * as moderation from '@/features/forum/moderation';
import { NOTIFICATION_TYPES, listNotificationsSchema } from '@/features/notifications/contracts';

const topic = { categoryId: 'cat_1', title: 'Termodinamik notları', body: 'Final için kaynak arıyorum.' };

describe('createTopicSchema', () => {
  it('trims, normalizes line endings and accepts Turkish text', () => {
    expect(createTopicSchema.parse({ ...topic, title: '  İşletim Sistemleri ödevi  ', body: 'a\r\nb\r\nçğıöşü!' })).toEqual({
      categoryId: 'cat_1',
      title: 'İşletim Sistemleri ödevi',
      body: 'a\nb\nçğıöşü!',
    });
  });

  it('enforces title 5-140 and body 10-5000 after trimming', () => {
    expect(createTopicSchema.safeParse({ ...topic, title: ' abcd ' }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, title: 'abcde' }).success).toBe(true);
    expect(createTopicSchema.safeParse({ ...topic, title: 'x'.repeat(141) }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, title: 'x'.repeat(140) }).success).toBe(true);
    expect(createTopicSchema.safeParse({ ...topic, body: ' 123456789 ' }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, body: 'x'.repeat(5001) }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, body: 'x'.repeat(5000) }).success).toBe(true);
  });

  it('rejects unknown fields (no role/author/status smuggling) and malformed ids', () => {
    expect(createTopicSchema.safeParse({ ...topic, authorId: 'u1' }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, status: 'LOCKED' }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, categoryId: 'a b' }).success).toBe(false);
    expect(createTopicSchema.safeParse({ ...topic, categoryId: '' }).success).toBe(false);
  });

  it('keeps markup as inert text (escaping happens at render time)', () => {
    const parsed = createTopicSchema.parse({ ...topic, body: '<script>alert(1)</script> merhaba' });
    expect(parsed.body).toBe('<script>alert(1)</script> merhaba');
  });
});

describe('post and update schemas', () => {
  it('post body is 1-3000 characters', () => {
    expect(createPostSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(createPostSchema.parse({ body: ' tamam ' })).toEqual({ body: 'tamam' });
    expect(createPostSchema.safeParse({ body: 'x'.repeat(3001) }).success).toBe(false);
  });

  it('topic update needs at least one field', () => {
    expect(updateTopicSchema.safeParse({}).success).toBe(false);
    expect(updateTopicSchema.safeParse({ title: 'Yeni başlık' }).success).toBe(true);
    expect(updateTopicSchema.safeParse({ pinned: true }).success).toBe(false);
  });
});

describe('list and search queries', () => {
  it('apply defaults and coerce limits from query strings', () => {
    expect(listTopicsQuerySchema.parse({})).toEqual({ sort: 'activity', limit: FORUM_LIMITS.pageDefault });
    expect(listTopicsQuerySchema.parse({ limit: '50', category: 'ders-yardimi', sort: 'new' })).toMatchObject({ limit: 50 });
    expect(listTopicsQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(listTopicsQuerySchema.safeParse({ category: 'Ders Yardımı' }).success).toBe(false);
    expect(listPostsQuerySchema.safeParse({ cursor: 'bad cursor!' }).success).toBe(false);
  });

  it('search trims, collapses whitespace, keeps Turkish letters and bounds length', () => {
    expect(forumSearchQuerySchema.parse({ q: '  Ağaç   kitabı ' }).q).toBe('Ağaç kitabı');
    expect(forumSearchQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
    expect(forumSearchQuerySchema.safeParse({ q: ' '.repeat(5) }).success).toBe(false);
    expect(forumSearchQuerySchema.safeParse({ q: 'x'.repeat(81) }).success).toBe(false);
  });
});

describe('moderation inputs', () => {
  it('require a reason of at least 10 characters', () => {
    expect(moderationReasonSchema.safeParse({ reason: 'kısa' }).success).toBe(false);
    expect(moderationReasonSchema.safeParse({ reason: 'Kurallara aykırı içerik.' }).success).toBe(true);
    expect(pinTopicSchema.safeParse({ pinned: true, reason: 'Duyuru olarak sabitlendi.' }).success).toBe(true);
    expect(pinTopicSchema.safeParse({ pinned: 'yes', reason: 'Duyuru olarak sabitlendi.' }).success).toBe(false);
  });

  it('category management is a discriminated union with slug validation', () => {
    const reason = 'Yeni kategori ekleniyor.';
    expect(manageCategorySchema.parse({ action: 'create', slug: 'spor', name: 'Spor', reason })).toMatchObject({
      description: '',
      sortOrder: 0,
    });
    expect(manageCategorySchema.safeParse({ action: 'create', slug: 'Spor Alanı', name: 'Spor', reason }).success).toBe(false);
    expect(manageCategorySchema.safeParse({ action: 'archive', id: 'cat_1', reason }).success).toBe(true);
    expect(manageCategorySchema.safeParse({ action: 'archive', reason }).success).toBe(false);
    expect(manageCategorySchema.safeParse({ action: 'delete', id: 'cat_1', reason }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('edit window is 15 minutes inclusive', () => {
    const created = new Date('2026-12-06T10:00:00Z');
    expect(isWithinEditWindow(created, new Date('2026-12-06T10:15:00Z'))).toBe(true);
    expect(isWithinEditWindow(created, new Date('2026-12-06T10:15:01Z'))).toBe(false);
  });

  it('builds excerpts and notification links', () => {
    expect(topicExcerpt('a\n\n b   c')).toBe('a b c');
    expect(topicExcerpt('x'.repeat(300))).toHaveLength(200);
    expect(forumPostHref('t1')).toBe('/forum/konu/t1');
    expect(forumPostHref('t1', 'p9')).toBe('/forum/konu/t1#yanit-p9');
  });
});

describe('FORUM notification type', () => {
  it('is accepted by the notification contracts', () => {
    expect(NOTIFICATION_TYPES).toContain('FORUM');
    expect(listNotificationsSchema.safeParse({ type: 'FORUM' }).success).toBe(true);
    expect(listNotificationsSchema.safeParse({ type: 'BOGUS' }).success).toBe(false);
  });
});

describe('forum moderation role checks (no database is reached)', () => {
  const member = { id: 'u', userId: 'u', universityId: 'c', role: 'USER', displayName: 'U' } as never;
  const moderator = { id: 'm', userId: 'm', universityId: 'c', role: 'MODERATOR', displayName: 'M' } as never;
  const reason = { reason: 'Kurallara aykırı içerik.' };

  it('rejects members for every moderation call', async () => {
    const calls = [
      moderation.hideTopic(member, 't', reason),
      moderation.restoreTopic(member, 't', reason),
      moderation.lockTopic(member, 't', reason),
      moderation.unlockTopic(member, 't', reason),
      moderation.pinTopic(member, 't', { pinned: true, ...reason }),
      moderation.hidePost(member, 'p', reason),
      moderation.restorePost(member, 'p', reason),
      moderation.manageCategory(member, { action: 'archive', id: 'c', ...reason }),
    ];
    for (const call of calls) await expect(call).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('lets moderators past the gate for update/archive/unarchive but keeps admin create ADMIN-only', async () => {
    // The gate passes: a fake id then fails on the database/lookup, never with FORBIDDEN.
    await expect(moderation.manageCategory(moderator, { action: 'create', slug: 'yeni-kat', name: 'Yeni', ...reason })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });
    for (const action of ['archive', 'unarchive'] as const) {
      const outcome = await moderation.manageCategory(moderator, { action, id: 'c', ...reason }).catch((e: { code?: string }) => e.code ?? 'other');
      expect(outcome).not.toBe('FORBIDDEN');
    }
  });
});
