import type { Prisma } from '../src/generated/prisma/client';

/**
 * Starter forum categories so the forum is never empty (docs/decisions/010-forum.md, "Member-created categories").
 * Applied by prisma/bootstrap-campus.ts on every release and by the demo seed (prisma/seed-forum.ts).
 * Contains no accounts or personal data. Existing rows are never touched: a category is created only when its slug
 * (or the same name, ignoring case and Turkish letters) is missing, so admin renames and archives survive.
 */
export const STARTER_FORUM_CATEGORIES = [
  { slug: 'genel', name: 'Genel', description: 'Kampüsle ilgili her konu için genel sohbet alanı.', sortOrder: 10 },
  { slug: 'ders-yardimi', name: 'Ders Yardımı', description: 'Ders, ödev ve sınav hazırlığı soruları.', sortOrder: 20 },
  {
    slug: 'akademik-kaynaklar',
    name: 'Akademik Kaynaklar',
    description: 'Ders notları, dijital kaynaklar ve çalışma materyali önerileri.',
    sortOrder: 25,
  },
  { slug: 'kampus-yasami', name: 'Kampüs Yaşamı', description: 'Etkinlikler, kulüpler, yemekhane ve ulaşım.', sortOrder: 30 },
  {
    slug: 'kitap-ve-notlar',
    name: 'Kitap ve Notlar',
    description: 'Ders kitabı ve not önerileri. Materyal paylaşmak için İlan paylaş bölümünü kullan.',
    sortOrder: 40,
  },
  { slug: 'staj-ve-kariyer', name: 'Staj ve Kariyer', description: 'Staj, iş ve kariyer deneyimleri ile sorular.', sortOrder: 50 },
  {
    slug: 'muhendislik-projeleri-ve-takimlar',
    name: 'Mühendislik Projeleri ve Takımlar',
    description: 'Proje fikirleri, yarışma takımları ve ortak çalışmalar.',
    sortOrder: 55,
  },
  {
    slug: 'oneri-ve-geri-bildirim',
    name: 'Öneri ve Geri Bildirim',
    description: 'Kampüs360 hakkındaki önerilerin ve geri bildirimlerin.',
    sortOrder: 60,
  },
] as const;

const fold = (value: string) =>
  value
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();

/** Idempotent; returns how many categories were created. Never updates or archives anything. */
export async function ensureStarterForumCategories(
  tx: Pick<Prisma.TransactionClient, 'forumCategory' | '$executeRaw'>,
  universityId: string,
): Promise<number> {
  // Same lock as createCategory (src/features/forum/service.ts) so a member and a deploy never race.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`forum-category:${universityId}`}))`;
  const existing = await tx.forumCategory.findMany({ where: { universityId }, select: { slug: true, name: true } });
  const slugs = new Set(existing.map((row) => row.slug));
  const names = new Set(existing.map((row) => fold(row.name)));
  let created = 0;
  for (const category of STARTER_FORUM_CATEGORIES) {
    if (slugs.has(category.slug) || names.has(fold(category.name))) continue;
    await tx.forumCategory.create({ data: { universityId, ...category } });
    created += 1;
  }
  return created;
}
