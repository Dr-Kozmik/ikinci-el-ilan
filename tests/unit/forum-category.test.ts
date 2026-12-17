import { describe, expect, it } from 'vitest';
import {
  RESERVED_CATEGORY_SLUGS,
  categorySlugCandidate,
  createCategorySchema,
  foldForumText,
  forumCategoryNameSchema,
  forumSlugSchema,
  isReservedCategorySlug,
  slugifyForumCategoryName,
} from '@/features/forum/contracts';
import { AUDIT_ACTIONS } from '@/lib/audit';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { STARTER_FORUM_CATEGORIES } from '../../prisma/forum-starter';

const ok = (name: string) => forumCategoryNameSchema.safeParse(name);

describe('Turkish-aware fold and slug generation', () => {
  it('folds ı ş ğ ü ö ç and dotted/dotless capitals', () => {
    expect(foldForumText('ışğüöç')).toBe('isguoc');
    expect(foldForumText('İSTANBUL IĞDIR')).toBe('istanbul igdir');
    expect(foldForumText('  Ders   Yardımı ')).toBe('ders yardimi');
    expect(foldForumText('Ders Yardımı')).toBe(foldForumText('ders yardimi'));
  });

  it('builds hyphenated lowercase slugs that satisfy forumSlugSchema', () => {
    expect(slugifyForumCategoryName('Öneri ve Geri Bildirim')).toBe('oneri-ve-geri-bildirim');
    expect(slugifyForumCategoryName('Çalışma & Sınav - Notları')).toBe('calisma-sinav-notlari');
    expect(slugifyForumCategoryName("Erasmus' ta yaşam")).toBe('erasmus-ta-yasam');
    for (const name of ['Şükrü’nün Kitapları', 'Ğ ğ', 'A1', 'Ü Ö Ç']) {
      expect(forumSlugSchema.safeParse(slugifyForumCategoryName(name)).success, name).toBe(true);
    }
  });

  it('keeps slugs within 60 characters including a numeric suffix', () => {
    const long = slugifyForumCategoryName('a'.repeat(120));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(categorySlugCandidate(long, 1)).toBe(long);
    const suffixed = categorySlugCandidate(long, 12);
    expect(suffixed.length).toBeLessThanOrEqual(60);
    expect(suffixed.endsWith('-12')).toBe(true);
    expect(categorySlugCandidate('genel', 2)).toBe('genel-2');
    expect(categorySlugCandidate('abc-', 3)).toBe('abc-3');
  });

  it('knows the reserved slugs', () => {
    expect([...RESERVED_CATEGORY_SLUGS].sort()).toEqual(['ara', 'kategori', 'konu', 'yeni']);
    for (const slug of ['konu', 'yeni', 'ara', 'kategori']) expect(isReservedCategorySlug(slug)).toBe(true);
    expect(isReservedCategorySlug('genel')).toBe(false);
    // "Konu" slugifies to a reserved slug; the service skips it for "konu-2".
    expect(isReservedCategorySlug(slugifyForumCategoryName('Konu'))).toBe(true);
    expect(isReservedCategorySlug(categorySlugCandidate('konu', 2))).toBe(false);
  });
});

describe('category name validation', () => {
  it('accepts letters, digits, spaces, & - and apostrophes and normalises whitespace', () => {
    expect(ok('Kitap & Notlar').success).toBe(true);
    expect(ok("Erasmus'ta Yaşam").success).toBe(true);
    expect(ok('Fizik 101').success).toBe(true);
    expect(ok('Çok-Şubeli Dersler').success).toBe(true);
    expect(forumCategoryNameSchema.parse('  Ders    Notları  ')).toBe('Ders Notları');
  });

  it('enforces 2 to 40 characters', () => {
    expect(ok('A').success).toBe(false);
    expect(ok('  ').success).toBe(false);
    expect(ok('Ab').success).toBe(true);
    expect(ok('a'.repeat(40)).success).toBe(true);
    expect(ok('a'.repeat(41)).success).toBe(false);
  });

  it('needs at least two letters or digits for a usable slug', () => {
    expect(ok('a&').success).toBe(false);
    expect(ok('&&').success).toBe(false);
    expect(ok('- -').success).toBe(false);
  });

  it('rejects URLs, mentions and disallowed characters', () => {
    for (const bad of ['http://x', 'https kategori', 'www sitem', 'Bana yaz @ali', 'a@b.com', 'ders.com', 'Notlar!', 'Ders (2)', 'a/b', '<b>Ders</b>', 'Ders #1', 'Emoji 😀 Ders']) {
      expect(ok(bad).success, bad).toBe(false);
    }
  });

  it('rejects control and invisible characters', () => {
    for (const bad of ['Ders\u0000Notları', 'Ders\u0007Notları', 'Ders​Notları', 'Ders‮VİP', 'Ders\u0085Notları']) {
      expect(ok(bad).success, JSON.stringify(bad)).toBe(false);
    }
    // Tabs and newlines collapse to single spaces instead of failing.
    expect(forumCategoryNameSchema.parse('Ders\tNotları\n')).toBe('Ders Notları');
  });
});

describe('createCategorySchema', () => {
  it('defaults the description and trims it', () => {
    expect(createCategorySchema.parse({ name: 'Yeni Kulüp' })).toEqual({ name: 'Yeni Kulüp', description: '' });
    expect(createCategorySchema.parse({ name: 'Yeni Kulüp', description: '  Kulüp duyuruları  ' }).description).toBe('Kulüp duyuruları');
  });

  it('limits the description to 140 characters and rejects links', () => {
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', description: 'a'.repeat(140) }).success).toBe(true);
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', description: 'a'.repeat(141) }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', description: 'bak www.ornek.com' }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', description: 'yaz: a@b.c' }).success).toBe(false);
  });

  it('is strict: a slug or sortOrder from the client is rejected', () => {
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', slug: 'konu' }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: 'Yeni Kulüp', sortOrder: 1 }).success).toBe(false);
  });
});

describe('abuse-control configuration', () => {
  it('limits creation to 3 per 24 hours per user and has an audit action', () => {
    expect(RATE_LIMITS.forumCategoryCreate).toMatchObject({ limit: 3, windowSeconds: 86_400 });
    expect(AUDIT_ACTIONS).toContain('CREATE_CATEGORY');
  });

  it('starter categories are valid, unique and not reserved', () => {
    expect(STARTER_FORUM_CATEGORIES.map((c) => c.slug)).toEqual([
      'genel',
      'ders-yardimi',
      'akademik-kaynaklar',
      'kampus-yasami',
      'kitap-ve-notlar',
      'staj-ve-kariyer',
      'muhendislik-projeleri-ve-takimlar',
      'oneri-ve-geri-bildirim',
    ]);
    const names = new Set<string>();
    for (const c of STARTER_FORUM_CATEGORIES) {
      expect(forumSlugSchema.safeParse(c.slug).success).toBe(true);
      expect(isReservedCategorySlug(c.slug)).toBe(false);
      expect(slugifyForumCategoryName(c.name)).toBe(c.slug);
      expect(c.description.length).toBeLessThanOrEqual(280);
      names.add(foldForumText(c.name));
    }
    expect(names.size).toBe(STARTER_FORUM_CATEGORIES.length);
  });
});
