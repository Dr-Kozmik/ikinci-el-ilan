import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type ListingCondition,
  type PriceMode,
} from '../src/generated/prisma/client';
import { storeListingImage } from '../src/lib/storage';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL to the local development or test database.');
const host = new URL(url).hostname;
if (
  process.env.NODE_ENV === 'production' ||
  !['localhost', '127.0.0.1', '[::1]', 'postgres', 'postgres-test'].includes(host)
) {
  throw new Error('Campus fixtures require a local development or test database.');
}
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

type SeedDepartment = {
  code: string;
  name: string;
};

type SeedCourse = {
  code: string;
  departmentCode: string;
  name: string;
  aliases: readonly string[];
};

type SeedListing = {
  id: string;
  sellerLetter: 'A' | 'B' | 'C';
  courseCode: string;
  title: string;
  description: string;
  condition: ListingCondition;
  priceMode: PriceMode;
  priceKurus: number;
  assetFile: string;
  storageKey: string;
};

const DEPARTMENTS: readonly SeedDepartment[] = [
  { code: 'MAK', name: 'Makine Mühendisliği' },
  { code: 'BM', name: 'Bilgisayar Mühendisliği' },
  { code: 'MAT', name: 'Matematik' },
  { code: 'KIM', name: 'Kimya' },
];

const COURSES: readonly SeedCourse[] = [
  {
    code: 'MAK-202',
    departmentCode: 'MAK',
    name: 'Termodinamik II',
    aliases: ['termo 2', 'termodinamik 2'],
  },
  {
    code: 'MAK-201',
    departmentCode: 'MAK',
    name: 'Mukavemet I',
    aliases: ['mukavemet 1', 'mukavemet'],
  },
  {
    code: 'MAK-301',
    departmentCode: 'MAK',
    name: 'Akışkanlar Mekaniği',
    aliases: ['akiskanlar', 'akışkanlar mekaniği'],
  },
  {
    code: 'MAT-104',
    departmentCode: 'MAT',
    name: 'Lineer Cebir',
    aliases: ['lineer cebir', 'lineer'],
  },
  {
    code: 'BM-204',
    departmentCode: 'BM',
    name: 'Veri Yapıları ve Algoritmalar',
    aliases: ['veri yapilari', 'veri yapıları', 'algoritmalar'],
  },
  {
    code: 'KIM-101',
    departmentCode: 'KIM',
    name: 'Genel Kimya I',
    aliases: ['genel kimya 1', 'kimya 1'],
  },
];

const SEED_LISTINGS: readonly SeedListing[] = [
  {
    id: 'seed_listing_termodinamik_2',
    sellerLetter: 'A',
    courseCode: 'MAK-202',
    title: 'Termodinamik II — Ders Kitabı',
    description:
      'Geçen dönem kullanıldı, sayfaları temiz ve altı çizili değil. Mühendislik kantini veya merkez kütüphane önünde elden teslim edilir.',
    condition: 'LIKE_NEW',
    priceMode: 'NEGOTIABLE',
    priceKurus: 48000,
    assetFile: 'termodinamik-2.webp',
    storageKey: 'demo/seed-termodinamik-2.webp',
  },
  {
    id: 'seed_listing_mukavemet_1',
    sellerLetter: 'B',
    courseCode: 'MAK-201',
    title: 'Mukavemet I — Temiz Nüsha',
    description:
      'Kapak köşelerinde hafif kullanım izi var, içerikte yırtık ya da eksik sayfa yok. Ders çıkışı kampüste teslim edebilirim.',
    condition: 'GOOD',
    priceMode: 'NEGOTIABLE',
    priceKurus: 38000,
    assetFile: 'mukavemet-1.webp',
    storageKey: 'demo/seed-mukavemet-1.webp',
  },
  {
    id: 'seed_listing_akiskanlar_mekanigi',
    sellerLetter: 'A',
    courseCode: 'MAK-301',
    title: 'Akışkanlar Mekaniği',
    description:
      'Çözümlü örnek bölümleri oldukça düzenli. Makine Mühendisliği binası önünde inceleyip teslim alabilirsiniz.',
    condition: 'GOOD',
    priceMode: 'FIXED',
    priceKurus: 42000,
    assetFile: 'akiskanlar-mekanigi.webp',
    storageKey: 'demo/seed-akiskanlar-mekanigi.webp',
  },
  {
    id: 'seed_listing_lineer_cebir',
    sellerLetter: 'C',
    courseCode: 'MAT-104',
    title: 'Lineer Cebir — Çözümlü Alıştırmalar',
    description:
      'İlk yıl dersleri için eksiksiz kaynak, yalnızca birkaç sayfada kurşun kalem notu bulunuyor.',
    condition: 'GOOD',
    priceMode: 'NEGOTIABLE',
    priceKurus: 32000,
    assetFile: 'lineer-cebir.webp',
    storageKey: 'demo/seed-lineer-cebir.webp',
  },
  {
    id: 'seed_listing_veri_yapilari',
    sellerLetter: 'B',
    courseCode: 'BM-204',
    title: 'Veri Yapıları ve Algoritmalar',
    description:
      'Yeni gibi durumda, neredeyse hiç açılmadı. Kampüs içi elden teslim için mesaj atabilirsiniz.',
    condition: 'LIKE_NEW',
    priceMode: 'NEGOTIABLE',
    priceKurus: 45000,
    assetFile: 'veri-yapilari.webp',
    storageKey: 'demo/seed-veri-yapilari.webp',
  },
  {
    id: 'seed_listing_genel_kimya_1',
    sellerLetter: 'C',
    courseCode: 'KIM-101',
    title: 'Genel Kimya I',
    description:
      'Temel mühendislik ve fen dersleri için uygun. Cilt sağlam, kampüste ortak bir noktada teslim edebilirim.',
    condition: 'FAIR',
    priceMode: 'FIXED',
    priceKurus: 26000,
    assetFile: 'genel-kimya-1.webp',
    storageKey: 'demo/seed-genel-kimya-1.webp',
  },
];

try {
  const pendingImages = await db.$transaction(async (tx) => {
    // Serialize simultaneous seed runs without changing existing fixture edits.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(627415001)`;

    const university = await tx.university.upsert({
      where: { slug: 'akdeniz' },
      create: { slug: 'akdeniz', name: 'Akdeniz Üniversitesi (örnek kampüs)' },
      update: {},
    });
    const universityId = university.id;
    const domain = 'ogr.akdeniz.edu.tr';
    const allowed = await tx.universityDomain.upsert({
      where: { domain },
      create: { universityId, domain },
      update: {},
    });
    if (allowed.universityId !== universityId) {
      throw new Error('Seed domain belongs to another campus.');
    }

    const departmentByCode = new Map<string, string>();
    for (const dept of DEPARTMENTS) {
      const row = await tx.department.upsert({
        where: { universityId_code: { universityId, code: dept.code } },
        create: { universityId, code: dept.code, name: dept.name },
        update: {},
      });
      departmentByCode.set(dept.code, row.id);
    }

    const courseByCode = new Map<string, string>();
    for (const course of COURSES) {
      const departmentId = departmentByCode.get(course.departmentCode) ?? null;
      const row = await tx.course.upsert({
        where: { universityId_code: { universityId, code: course.code } },
        create: { universityId, departmentId, code: course.code, name: course.name },
        update: {},
      });
      courseByCode.set(course.code, row.id);
      await tx.courseAlias.createMany({
        data: course.aliases.map((alias) => ({ courseId: row.id, alias })),
        skipDuplicates: true,
      });
    }

    // Synthetic demo accounts. Login is Email OTP only (no passwords); codes land in Mailpit.
    const DEMO_ACCOUNTS = [
      { key: 'ADMIN', email: 'demo.admin@ogr.akdeniz.edu.tr', name: 'Kampüs Moderatör', dept: 'BM', role: 'MODERATOR' },
      { key: 'A', email: 'demo.ayse@ogr.akdeniz.edu.tr', name: 'Ayşe Demir', dept: 'MAK', role: 'USER' },
      { key: 'B', email: 'demo.mehmet@ogr.akdeniz.edu.tr', name: 'Mehmet Kaya', dept: 'BM', role: 'USER' },
      { key: 'C', email: 'demo.zeynep@ogr.akdeniz.edu.tr', name: 'Zeynep Arslan', dept: 'MAT', role: 'USER' },
      { key: 'BUYER', email: 'demo.can@ogr.akdeniz.edu.tr', name: 'Can Yıldız', dept: 'MAK', role: 'USER' },
    ] as const;
    const userByLetter = new Map<string, string>();
    for (const account of DEMO_ACCOUNTS) {
      const departmentId = departmentByCode.get(account.dept)!;
      const user = await tx.user.upsert({
        where: { email: account.email },
        create: { name: account.name, email: account.email, emailVerified: true, role: account.role },
        update: { role: account.role },
      });
      await tx.profile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          universityId,
          departmentId,
          displayName: account.name,
          emailVerifiedAt: new Date(),
        },
        update: {},
      });
      userByLetter.set(account.key, user.id);
    }

    const listingsNeedingImages: SeedListing[] = [];
    for (const item of SEED_LISTINGS) {
      const sellerId = userByLetter.get(item.sellerLetter)!;
      const courseId = courseByCode.get(item.courseCode) ?? null;
      const listing = await tx.listing.upsert({
        where: { id: item.id },
        create: {
          id: item.id,
          universityId,
          sellerId,
          courseId,
          category: 'BOOK',
          title: item.title,
          description: item.description,
          condition: item.condition,
          priceMode: item.priceMode,
          priceKurus: item.priceKurus,
          status: 'ACTIVE',
        },
        update: { sellerId },
        select: {
          id: true,
          _count: { select: { images: true } },
        },
      });
      if (listing._count.images === 0) {
        listingsNeedingImages.push(item);
      }
    }

    return listingsNeedingImages;
  });

  let uploadedCount = 0;
  if (pendingImages.length > 0) {
    const assetsDir = path.resolve(process.cwd(), 'public/assets/demo');
    for (const item of pendingImages) {
      const bytes = await readFile(path.join(assetsDir, item.assetFile));
      await storeListingImage(item.storageKey, bytes, 'image/webp');
      const result = await db.listingImage.createMany({
        data: [
          {
            listingId: item.id,
            storageKey: item.storageKey,
            order: 0,
            mimeType: 'image/webp',
            sizeBytes: bytes.byteLength,
          },
        ],
        skipDuplicates: true,
      });
      uploadedCount += result.count;
    }
  }

  console.info(
    `Local campus, courses, five demo accounts, and ${SEED_LISTINGS.length} demo listings are ready (${uploadedCount} demo photo(s) uploaded to storage; ${SEED_LISTINGS.length - pendingImages.length} skipped as existing).`,
  );
} finally {
  await db.$disconnect();
}
