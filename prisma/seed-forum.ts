import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { assertDemoSeedAllowed } from './seed-guard';

/**
 * Forum seed: categories for the pilot campus (idempotent). Loaded by prisma/seed.ts after the campus
 * exists, and runnable on its own: `pnpm exec tsx prisma/seed-forum.ts` (same ALLOW_DEMO_SEED guard).
 *
 * Ownership: Paket A wrote this skeleton; Paket B fills in sample topics/posts (use the `demo.*`
 * accounts created by prisma/seed.ts) and keeps it idempotent with fixed ids.
 */
export const FORUM_SEED_CATEGORIES = [
  { slug: 'genel', name: 'Genel', description: 'Kampüsle ilgili her konu için genel sohbet alanı.', sortOrder: 10 },
  { slug: 'ders-yardimi', name: 'Ders yardımı', description: 'Ders, ödev ve sınav hazırlığı soruları.', sortOrder: 20 },
  { slug: 'kampus-yasami', name: 'Kampüs yaşamı', description: 'Etkinlikler, kulüpler, yemekhane ve ulaşım.', sortOrder: 30 },
  { slug: 'kitap-ve-kaynak', name: 'Kitap ve kaynak', description: 'Ders kitabı ve kaynak önerileri. Satış ilanları için İlanlar bölümünü kullan.', sortOrder: 40 },
  { slug: 'duyurular', name: 'Duyurular', description: 'Kampüs topluluğu için genel duyurular.', sortOrder: 50 },
] as const;

const url = assertDemoSeedAllowed();
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  const university = await db.university.findUnique({ where: { slug: 'akdeniz' }, select: { id: true } });
  if (!university) throw new Error('Run prisma/seed.ts first: the "akdeniz" campus does not exist.');
  for (const category of FORUM_SEED_CATEGORIES) {
    await db.forumCategory.upsert({
      where: { universityId_slug: { universityId: university.id, slug: category.slug } },
      create: { universityId: university.id, ...category },
      update: {},
    });
  }
  // TODO(Paket B): sample topics and replies authored by the demo accounts.
  console.info(`Forum categories are ready (${FORUM_SEED_CATEGORIES.length}).`);
} finally {
  await db.$disconnect();
}
