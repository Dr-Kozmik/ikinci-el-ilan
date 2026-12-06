import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { assertDemoSeedAllowed } from './seed-guard';

/**
 * Forum seed: categories for the pilot campus (idempotent). Loaded by prisma/seed.ts after the campus
 * exists, and runnable on its own: `pnpm exec tsx prisma/seed-forum.ts` (same ALLOW_DEMO_SEED guard).
 *
 * Sample topics and replies are authored by the `demo.*` accounts created by prisma/seed.ts and use fixed ids,
 * so re-running is idempotent. Topics are skipped when the demo accounts do not exist.
 */
export const FORUM_SEED_CATEGORIES = [
  { slug: 'genel', name: 'Genel', description: 'Kampüsle ilgili her konu için genel sohbet alanı.', sortOrder: 10 },
  { slug: 'ders-yardimi', name: 'Ders yardımı', description: 'Ders, ödev ve sınav hazırlığı soruları.', sortOrder: 20 },
  { slug: 'kampus-yasami', name: 'Kampüs yaşamı', description: 'Etkinlikler, kulüpler, yemekhane ve ulaşım.', sortOrder: 30 },
  { slug: 'kitap-ve-kaynak', name: 'Kitap ve kaynak', description: 'Ders kitabı ve kaynak önerileri. Satış ilanları için İlanlar bölümünü kullan.', sortOrder: 40 },
  { slug: 'duyurular', name: 'Duyurular', description: 'Kampüs topluluğu için genel duyurular.', sortOrder: 50 },
] as const;

const DEMO_AUTHORS = ['ayse', 'mehmet', 'zeynep', 'can', 'admin'] as const;

type SeedTopic = {
  id: string;
  category: string;
  author: (typeof DEMO_AUTHORS)[number];
  pinned?: boolean;
  hoursAgo: number;
  title: string;
  body: string;
  replies: readonly { author: (typeof DEMO_AUTHORS)[number]; body: string }[];
};

const FORUM_SEED_TOPICS: readonly SeedTopic[] = [
  {
    id: 'seed-forum-kurallar',
    category: 'genel',
    author: 'admin',
    pinned: true,
    hoursAgo: 72,
    title: 'Forum kuralları ve nasıl kullanılır',
    body: 'Burası kampüs topluluğunun soru ve sohbet alanı.\n\nSatış, fiyat ve iletişim bilgisi paylaşımı forumda yer almaz; bunlar için İlanlar bölümünü kullan. Saygılı ol, uygunsuz içeriği Bildir düğmesiyle moderatörlere ilet.',
    replies: [],
  },
  {
    id: 'seed-forum-termo',
    category: 'ders-yardimi',
    author: 'ayse',
    hoursAgo: 30,
    title: 'Termodinamik 2 vizesine nasıl çalışıyorsunuz?',
    body: 'Merhaba, termodinamik 2 vizesi için çıkmış soruları nereden bulabilirim? Çalışma grubu kurmak isteyen var mı?',
    replies: [
      { author: 'mehmet', body: 'Geçen dönemin sorularını ders notlarında topluyoruz, hafta sonu kütüphanede buluşabiliriz.' },
      { author: 'zeynep', body: 'Çalışma grubuna ben de varım. Işık hızında değil ama düzenli çalışırız.' },
    ],
  },
  {
    id: 'seed-forum-yemekhane',
    category: 'kampus-yasami',
    author: 'can',
    hoursAgo: 8,
    title: 'Yemekhane saatleri sınav haftasında değişiyor mu?',
    body: 'Sınav haftasında yemekhanenin akşam saatleri uzatılıyor mu, bilen var mı?',
    replies: [{ author: 'ayse', body: 'Geçen dönem 19.30’a kadar açıktı, duyuruları takip etmekte fayda var.' }],
  },
];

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
  const authors = new Map(
    (
      await db.user.findMany({
        where: { email: { in: DEMO_AUTHORS.map((a) => `demo.${a}@ogr.akdeniz.edu.tr`) } },
        select: { id: true, email: true },
      })
    ).map((user) => [user.email.split('@')[0].replace('demo.', ''), user.id]),
  );
  const categories = new Map(
    (await db.forumCategory.findMany({ where: { universityId: university.id }, select: { id: true, slug: true } })).map((c) => [c.slug, c.id]),
  );
  let seeded = 0;
  for (const sample of FORUM_SEED_TOPICS) {
    const authorId = authors.get(sample.author);
    const categoryId = categories.get(sample.category);
    if (!authorId || !categoryId) continue;
    const createdAt = new Date(Date.now() - sample.hoursAgo * 3_600_000);
    await db.forumTopic.upsert({
      where: { id: sample.id },
      create: {
        id: sample.id,
        universityId: university.id,
        categoryId,
        authorId,
        title: sample.title,
        body: sample.body,
        pinned: sample.pinned ?? false,
        postCount: sample.replies.length,
        createdAt,
        lastPostAt: createdAt,
      },
      update: {},
    });
    let lastPostAt = createdAt;
    for (const [index, reply] of sample.replies.entries()) {
      const replyAuthor = authors.get(reply.author);
      if (!replyAuthor) continue;
      lastPostAt = new Date(createdAt.getTime() + (index + 1) * 20 * 60_000);
      await db.forumPost.upsert({
        where: { id: `${sample.id}-r${index + 1}` },
        create: { id: `${sample.id}-r${index + 1}`, topicId: sample.id, authorId: replyAuthor, body: reply.body, createdAt: lastPostAt },
        update: {},
      });
    }
    await db.forumTopic.update({ where: { id: sample.id }, data: { lastPostAt, postCount: sample.replies.length } });
    seeded += 1;
  }
  console.info(`Forum sample topics are ready (${seeded}).`);
  console.info(`Forum categories are ready (${FORUM_SEED_CATEGORIES.length}).`);
} finally {
  await db.$disconnect();
}
