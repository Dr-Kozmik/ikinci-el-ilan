import { afterAll, describe, expect, it } from 'vitest';
import { ensureStarterForumCategories, STARTER_FORUM_CATEGORIES } from '../../prisma/forum-starter';
import { createFactories, createTestDb } from '../helpers/factories';

const db = createTestDb();
const f = createFactories(db);

afterAll(async () => {
  try {
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

const run = (universityId: string) => db.$transaction((tx) => ensureStarterForumCategories(tx, universityId));

describe('starter forum categories (prisma/bootstrap-campus.ts)', () => {
  it('creates the eight ACTIVE categories once; the second run changes nothing', async () => {
    const { id } = await f.university();
    expect(await run(id)).toBe(8);
    const first = await db.forumCategory.findMany({ where: { universityId: id }, orderBy: { sortOrder: 'asc' } });
    expect(first.map((c) => [c.slug, c.name])).toEqual([
      ['genel', 'Genel'],
      ['ders-yardimi', 'Ders Yardımı'],
      ['akademik-kaynaklar', 'Akademik Kaynaklar'],
      ['kampus-yasami', 'Kampüs Yaşamı'],
      ['kitap-ve-notlar', 'Kitap ve Notlar'],
      ['staj-ve-kariyer', 'Staj ve Kariyer'],
      ['muhendislik-projeleri-ve-takimlar', 'Mühendislik Projeleri ve Takımlar'],
      ['oneri-ve-geri-bildirim', 'Öneri ve Geri Bildirim'],
    ]);
    expect(first.every((c) => c.archivedAt === null && c.description.length > 0)).toBe(true);
    expect(await run(id)).toBe(0);
    const second = await db.forumCategory.findMany({ where: { universityId: id }, orderBy: { sortOrder: 'asc' } });
    expect(second).toEqual(first);
  });

  it('never overwrites admin renames or archives and does not re-create a renamed category', async () => {
    const { id } = await f.university();
    await run(id);
    await db.forumCategory.update({ where: { universityId_slug: { universityId: id, slug: 'genel' } }, data: { name: 'Sohbet', description: 'Özel açıklama', sortOrder: 99 } });
    await db.forumCategory.update({ where: { universityId_slug: { universityId: id, slug: 'staj-ve-kariyer' } }, data: { archivedAt: new Date() } });
    await db.forumCategory.delete({ where: { universityId_slug: { universityId: id, slug: 'kitap-ve-notlar' } } });
    expect(await run(id)).toBe(1); // only the deleted one comes back
    expect(await db.forumCategory.findUniqueOrThrow({ where: { universityId_slug: { universityId: id, slug: 'genel' } } })).toMatchObject({ name: 'Sohbet', description: 'Özel açıklama', sortOrder: 99 });
    expect((await db.forumCategory.findUniqueOrThrow({ where: { universityId_slug: { universityId: id, slug: 'staj-ve-kariyer' } } })).archivedAt).not.toBeNull();
    expect(await db.forumCategory.count({ where: { universityId: id } })).toBe(STARTER_FORUM_CATEGORIES.length);
  });

  it('skips a starter whose name a member already created under another slug', async () => {
    const { id } = await f.university();
    await f.category({ universityId: id, slug: 'ders-yardimi-2', name: 'ders yardimi' });
    expect(await run(id)).toBe(7);
    expect(await db.forumCategory.count({ where: { universityId: id, slug: 'ders-yardimi' } })).toBe(0);
  });

  it('keeps campuses apart and tolerates concurrent runs', async () => {
    const [a, b] = [(await f.university()).id, (await f.university()).id];
    await Promise.all([run(a), run(a), run(b)]);
    expect(await db.forumCategory.count({ where: { universityId: a } })).toBe(8);
    expect(await db.forumCategory.count({ where: { universityId: b } })).toBe(8);
  });
});
