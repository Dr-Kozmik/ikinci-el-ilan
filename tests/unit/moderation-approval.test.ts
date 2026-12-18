import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';
import type { ForumViewer } from '@/features/forum/policy';

vi.mock('@/lib/db', () => ({ db: {}, lockListing: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  getVerifiedIdentity: vi.fn(async () => null),
  requireVerifiedIdentity: vi.fn(),
}));
vi.mock('@/lib/rate-limit', () => ({
  enforceRateLimit: vi.fn(),
  RATE_LIMITS: { guestRead: { purpose: 'guest:read', limit: 120, windowSeconds: 60, message: '' } },
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

import {
  TOPIC_SIGNIFICANT_CHAR_DIFF,
  TOPIC_SIGNIFICANT_RATIO,
  boundedEditDistance,
  isSignificantListingEdit,
  isSignificantTopicEdit,
  normalizeForDiff,
  type ListingSignificantFields,
} from '@/features/moderation/significance';
import {
  listingVisibleTo,
  publicListingDetailWhere,
  publicListingListWhere,
} from '@/features/listings/access';
import {
  publicForumTopicWhere,
  visibleTopicWhere,
} from '@/features/forum/access';
import { createListingSchema, updateListingSchema } from '@/features/listings/contracts';
import { createTopicSchema, updateTopicSchema } from '@/features/forum/contracts';
import {
  approveSubmissionSchema,
  rejectSubmissionSchema,
  removeContentSchema,
} from '@/features/admin/moderation-contracts';

const UNI = 'uni_campus_1';

function makeActor(role: Actor['role'], userId = 'user_1'): Actor {
  return {
    id: userId,
    userId,
    universityId: UNI,
    role,
    displayName: 'Test Kullanici',
  };
}

const guestViewer: GuestViewer = {
  guest: true,
  universityId: UNI,
  userId: null,
  role: 'GUEST',
};

describe('moderation significance heuristics (significance.ts)', () => {
  describe('normalizeForDiff', () => {
    it('normalizes Turkish case, whitespace, line endings, and NFC composition', () => {
      // Turkish dotted/dotless I: İ -> i, I -> ı
      expect(normalizeForDiff('İSTANBUL IŞIK ŞĞÇÖÜ')).toBe('istanbul ışık şğçöü');
      // Whitespace collapse & CRLF
      expect(normalizeForDiff('  Ders\r\n\tnotları   \n  paylaşımı  ')).toBe('ders notları paylaşımı');
      // NFD decomposed characters match NFC composed forms
      const decomposed = 'o\u0308g\u0306renci u\u0308niversitesi';
      expect(normalizeForDiff(decomposed)).toBe(normalizeForDiff('Öğrenci Üniversitesi'));
    });
  });

  describe('isSignificantTopicEdit', () => {
    it('flags any normalized title change as significant, even a single letter', () => {
      expect(
        isSignificantTopicEdit(
          { title: 'Lineer Cebir Notları', body: 'Bu konu ders notları hakkındadır.' },
          { title: 'Lineer Cebir Notlar', body: 'Bu konu ders notları hakkındadır.' },
        ),
      ).toBe(true);
    });

    it('treats title-only Turkish case or whitespace differences as non-significant', () => {
      expect(
        isSignificantTopicEdit(
          { title: '  İSTATİSTİK   VE  OLASİLİK  ', body: 'Aynı içerik metni burada duruyor.' },
          { title: 'istatistik ve olasilik', body: 'Aynı   içerik\nmetni burada duruyor.' },
        ),
      ).toBe(false);

      expect(
        isSignificantTopicEdit(
          { title: 'ISINMA DERSİ', body: 'Aynı içerik metni burada duruyor.' },
          { title: 'ısınma dersi', body: 'Aynı içerik metni burada duruyor.' },
        ),
      ).toBe(false);
    });

    it('treats minor body edits (<= 20% and < 80 chars) as non-significant', () => {
      const body200 = `${'a'.repeat(190)}yanlis_kel`;
      const fixed200 = `${'a'.repeat(190)}yanlış_kel`;
      expect(body200.length).toBe(200);
      expect(isSignificantTopicEdit({ title: 'Başlık', body: body200 }, { title: 'Başlık', body: fixed200 })).toBe(
        false,
      );
    });

    it('flags body edits > 20% as significant even when fewer than 80 chars changed', () => {
      const body50 = 'a'.repeat(50);
      const changed50 = `${'b'.repeat(15)}${'a'.repeat(35)}`;
      expect(boundedEditDistance(body50, changed50)).toBe(15);
      expect(15 / 50).toBeGreaterThan(TOPIC_SIGNIFICANT_RATIO);
      expect(
        isSignificantTopicEdit({ title: 'Başlık', body: body50 }, { title: 'Başlık', body: changed50 }),
      ).toBe(true);
    });

    it('flags body edits >= 80 chars as significant even when ratio <= 20%', () => {
      const body1000 = 'a'.repeat(1000);
      const changed1000 = `${'b'.repeat(85)}${'a'.repeat(915)}`;
      expect(85 / 1000).toBeLessThan(TOPIC_SIGNIFICANT_RATIO);
      expect(
        isSignificantTopicEdit({ title: 'Başlık', body: body1000 }, { title: 'Başlık', body: changed1000 }),
      ).toBe(true);
    });

    it('enforces exact boundaries: 20% exact vs >20%, and 79 chars vs 80 chars', () => {
      // Exact 20%: 20 / 100 = 0.20 -> NOT significant
      const body100 = 'a'.repeat(100);
      const diff20 = `${'b'.repeat(20)}${'a'.repeat(80)}`;
      const diff21 = `${'b'.repeat(21)}${'a'.repeat(79)}`;
      expect(isSignificantTopicEdit({ title: 'Başlık', body: body100 }, { title: 'Başlık', body: diff20 })).toBe(false);
      expect(isSignificantTopicEdit({ title: 'Başlık', body: body100 }, { title: 'Başlık', body: diff21 })).toBe(true);

      // Exact 79 vs 80 chars in a 500-char body (79/500 = 0.158 <= 0.20)
      const body500 = 'a'.repeat(500);
      const diff79 = `${'b'.repeat(TOPIC_SIGNIFICANT_CHAR_DIFF - 1)}${'a'.repeat(500 - (TOPIC_SIGNIFICANT_CHAR_DIFF - 1))}`;
      const diff80 = `${'b'.repeat(TOPIC_SIGNIFICANT_CHAR_DIFF)}${'a'.repeat(500 - TOPIC_SIGNIFICANT_CHAR_DIFF)}`;
      expect(isSignificantTopicEdit({ title: 'Başlık', body: body500 }, { title: 'Başlık', body: diff79 })).toBe(false);
      expect(isSignificantTopicEdit({ title: 'Başlık', body: body500 }, { title: 'Başlık', body: diff80 })).toBe(true);
    });
  });

  describe('isSignificantListingEdit', () => {
    const base: ListingSignificantFields = {
      title: 'Termodinamik I',
      description: 'Temiz kullanılmış ders kitabı, az notlu.',
      category: 'BOOK',
      condition: 'GOOD',
      courseId: 'course_mak201',
    };

    it('returns false when none of the significant fields changed', () => {
      expect(isSignificantListingEdit(base, { ...base })).toBe(false);
    });

    it('returns true when any of title, description, category, condition, or courseId changes', () => {
      expect(isSignificantListingEdit(base, { ...base, title: 'Termodinamik II' })).toBe(true);
      expect(isSignificantListingEdit(base, { ...base, description: 'Yeni açıklama metni burada.' })).toBe(true);
      expect(isSignificantListingEdit(base, { ...base, category: 'NOTES' })).toBe(true);
      expect(isSignificantListingEdit(base, { ...base, condition: 'LIKE_NEW' })).toBe(true);
      expect(isSignificantListingEdit(base, { ...base, courseId: 'course_mak202' })).toBe(true);
      expect(isSignificantListingEdit(base, { ...base, courseId: null })).toBe(true);
      expect(isSignificantListingEdit({ ...base, courseId: null }, { ...base, courseId: 'course_mak201' })).toBe(true);
    });
  });
});

describe('visibility where builders', () => {
  describe('listings access predicates', () => {
    it('publicListingListWhere requires APPROVED and ACTIVE/RESERVED', () => {
      expect(publicListingListWhere(UNI)).toEqual({
        universityId: UNI,
        moderationStatus: 'APPROVED',
        status: { in: ['ACTIVE', 'RESERVED'] },
      });
    });

    it('publicListingDetailWhere requires APPROVED and ACTIVE/RESERVED/SOLD', () => {
      expect(publicListingDetailWhere(UNI)).toEqual({
        universityId: UNI,
        moderationStatus: 'APPROVED',
        status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
      });
    });

    it('listingVisibleTo scopes guest, regular member, and moderator/admin properly', () => {
      expect(listingVisibleTo(guestViewer)).toEqual(publicListingDetailWhere(UNI));

      const member = makeActor('USER', 'user_member');
      expect(listingVisibleTo(member)).toEqual({
        universityId: UNI,
        OR: [publicListingDetailWhere(UNI), { sellerId: 'user_member', status: { not: 'DELETED' } }],
      });

      const moderator = makeActor('MODERATOR', 'user_mod');
      expect(listingVisibleTo(moderator)).toEqual({ universityId: UNI });

      const admin = makeActor('ADMIN', 'user_admin');
      expect(listingVisibleTo(admin)).toEqual({ universityId: UNI });
    });
  });

  describe('forum access predicates', () => {
    it('publicForumTopicWhere requires APPROVED and OPEN/LOCKED', () => {
      expect(publicForumTopicWhere(UNI)).toEqual({
        universityId: UNI,
        moderationStatus: 'APPROVED',
        status: { in: ['OPEN', 'LOCKED'] },
      });
    });

    it('visibleTopicWhere restricts guests to APPROVED public/deleted-with-posts topics', () => {
      const guestForum: ForumViewer = { userId: null, guest: true, moderator: false, blockedIds: new Set() };
      expect(visibleTopicWhere(guestViewer, guestForum)).toEqual({
        universityId: UNI,
        OR: [
          { moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } },
          { moderationStatus: 'APPROVED', status: 'DELETED', postCount: { gt: 0 } },
        ],
      });
    });

    it('visibleTopicWhere excludes PENDING/REJECTED for regular members and applies block filters', () => {
      const member = makeActor('USER', 'user_member');
      const viewerNoBlocks: ForumViewer = { userId: member.userId, moderator: false, blockedIds: new Set() };
      const whereNoBlocks = visibleTopicWhere(member, viewerNoBlocks);
      expect(whereNoBlocks).toEqual({
        universityId: UNI,
        OR: [
          { moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } },
          { status: 'HIDDEN', authorId: member.userId },
          { moderationStatus: 'APPROVED', status: 'DELETED', postCount: { gt: 0 } },
        ],
      });
      expect(JSON.stringify(whereNoBlocks)).not.toContain('PENDING');
      expect(JSON.stringify(whereNoBlocks)).not.toContain('REJECTED');

      const viewerWithBlocks: ForumViewer = {
        userId: member.userId,
        moderator: false,
        blockedIds: new Set(['blocked_1']),
      };
      expect(visibleTopicWhere(member, viewerWithBlocks)).toMatchObject({
        universityId: UNI,
        authorId: { notIn: ['blocked_1'] },
      });
    });

    it('visibleTopicWhere limits moderators in public forum lists to APPROVED and REMOVED only', () => {
      const mod = makeActor('MODERATOR', 'user_mod');
      const modViewer: ForumViewer = { userId: mod.userId, moderator: true, blockedIds: new Set() };
      expect(visibleTopicWhere(mod, modViewer)).toEqual({
        universityId: UNI,
        moderationStatus: { in: ['APPROVED', 'REMOVED'] },
      });
    });
  });
});

describe('Zod schemas reject privileged/moderation fields and validate moderation inputs', () => {
  const listingPrivilegedCases = [
    { moderationStatus: 'APPROVED' },
    { status: 'ACTIVE' },
    { publishedAt: new Date().toISOString() },
    { approved: true },
    { moderatedById: 'user_mod' },
  ] as const;

  it.each(listingPrivilegedCases)(
    'createListingSchema and updateListingSchema reject privileged field %o',
    (injected) => {
      const base = { title: 'Lineer Cebir Kitabı', description: 'Temiz kullanılmış ders kitabı.' };
      expect(createListingSchema.safeParse({ ...base, ...injected }).success).toBe(false);
      expect(updateListingSchema.safeParse({ ...base, ...injected }).success).toBe(false);
    },
  );

  const topicPrivilegedCases = [
    { moderationStatus: 'APPROVED' },
    { status: 'OPEN' },
    { publishedAt: new Date().toISOString() },
    { approved: true },
  ] as const;

  it.each(topicPrivilegedCases)(
    'createTopicSchema and updateTopicSchema reject privileged field %o',
    (injected) => {
      const createBase = {
        categoryId: 'cat_1',
        title: 'Sınav takvimi hakkında soru',
        body: 'Vize sınav takvimi ne zaman açıklanıyor bilen var mı?',
      };
      const updateBase = { title: 'Güncel sınav takvimi başlığı' };
      expect(createTopicSchema.safeParse({ ...createBase, ...injected }).success).toBe(false);
      expect(updateTopicSchema.safeParse({ ...updateBase, ...injected }).success).toBe(false);
    },
  );

  describe('rejectSubmissionSchema', () => {
    it('rejects missing, short (<10 chars), or overly long (>500 chars) reason', () => {
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 1 }).success).toBe(false);
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 1, reason: '' }).success).toBe(false);
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 1, reason: '123456789' }).success).toBe(false);
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 1, reason: '   kısa   ' }).success).toBe(false);
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 1, reason: 'a'.repeat(501) }).success).toBe(false);
      expect(rejectSubmissionSchema.safeParse({ expectedRevision: 0, reason: 'Geçerli bir ret gerekçesi.' }).success).toBe(
        false,
      );
      expect(
        rejectSubmissionSchema.safeParse({
          expectedRevision: 1,
          reason: 'Geçerli bir ret gerekçesi.',
          extra: true,
        }).success,
      ).toBe(false);
    });

    it('accepts boundary valid reasons (10 and 500 chars) with positive int expectedRevision', () => {
      expect(rejectSubmissionSchema.parse({ expectedRevision: 1, reason: 'a'.repeat(10) })).toEqual({
        expectedRevision: 1,
        reason: 'a'.repeat(10),
      });
      expect(
        rejectSubmissionSchema.parse({
          expectedRevision: 3,
          reason: 'a'.repeat(500),
          internalNote: 'İç not',
        }),
      ).toEqual({
        expectedRevision: 3,
        reason: 'a'.repeat(500),
        internalNote: 'İç not',
      });
    });
  });

  describe('approveSubmissionSchema', () => {
    it('requires a positive integer expectedRevision and rejects extra fields', () => {
      expect(approveSubmissionSchema.parse({ expectedRevision: 1 })).toEqual({ expectedRevision: 1 });
      expect(approveSubmissionSchema.parse({ expectedRevision: 42 })).toEqual({ expectedRevision: 42 });

      expect(approveSubmissionSchema.safeParse({}).success).toBe(false);
      expect(approveSubmissionSchema.safeParse({ expectedRevision: 0 }).success).toBe(false);
      expect(approveSubmissionSchema.safeParse({ expectedRevision: -1 }).success).toBe(false);
      expect(approveSubmissionSchema.safeParse({ expectedRevision: 1.5 }).success).toBe(false);
      expect(approveSubmissionSchema.safeParse({ expectedRevision: '1' }).success).toBe(false);
      expect(approveSubmissionSchema.safeParse({ expectedRevision: 1, extra: 'no' }).success).toBe(false);
    });
  });

  describe('removeContentSchema', () => {
    it('validates target, id, and reason (10..500 chars) strictly', () => {
      for (const target of ['LISTING', 'FORUM_TOPIC', 'FORUM_POST'] as const) {
        expect(
          removeContentSchema.parse({
            target,
            id: 'target_123-abc',
            reason: 'Topluluk kurallarına aykırı içerik.',
          }),
        ).toEqual({
          target,
          id: 'target_123-abc',
          reason: 'Topluluk kurallarına aykırı içerik.',
        });
      }

      expect(
        removeContentSchema.safeParse({
          target: 'USER',
          id: 'target_1',
          reason: 'Topluluk kurallarına aykırı içerik.',
        }).success,
      ).toBe(false);
      expect(
        removeContentSchema.safeParse({
          target: 'LISTING',
          id: 'bad/id',
          reason: 'Topluluk kurallarına aykırı içerik.',
        }).success,
      ).toBe(false);
      expect(
        removeContentSchema.safeParse({
          target: 'LISTING',
          id: 'target_1',
          reason: 'kısa',
        }).success,
      ).toBe(false);
      expect(
        removeContentSchema.safeParse({
          target: 'LISTING',
          id: 'target_1',
          reason: 'a'.repeat(501),
        }).success,
      ).toBe(false);
      expect(
        removeContentSchema.safeParse({
          target: 'LISTING',
          id: 'target_1',
          reason: 'Topluluk kurallarına aykırı içerik.',
          extra: 1,
        }).success,
      ).toBe(false);
    });
  });
});
