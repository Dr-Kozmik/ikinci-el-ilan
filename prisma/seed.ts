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
import { maskDisplayName } from '../src/features/profiles/identity';
import { ensureCampusReference } from './campus-data';
import { assertDemoSeedAllowed } from './seed-guard';

const url = assertDemoSeedAllowed();
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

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

const SEED_LISTINGS: readonly SeedListing[] = [
  {
    id: 'seed_listing_termodinamik_2',
    sellerLetter: 'A',
    courseCode: 'MAK-202',
    title: 'Termodinamik II — Ders Kitabı',
    description:
      'Geçen dönem kullanıldı, sayfaları temiz ve altı çizili değil. Mühendislik kantini veya merkez kütüphane önünde elden teslim edilir.',
    condition: 'LIKE_NEW',
    priceMode: 'FREE',
    priceKurus: 0,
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
    priceMode: 'SWAP',
    priceKurus: 0,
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
    priceMode: 'FREE',
    priceKurus: 0,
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
    priceMode: 'SWAP',
    priceKurus: 0,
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
    priceMode: 'FREE',
    priceKurus: 0,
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
    priceMode: 'SWAP',
    priceKurus: 0,
    assetFile: 'genel-kimya-1.webp',
    storageKey: 'demo/seed-genel-kimya-1.webp',
  },
];

try {
  const pendingImages = await db.$transaction(async (tx) => {
    const { universityId, departmentByCode, courseByCode } = await ensureCampusReference(tx);

    // Synthetic demo accounts. Login is Email OTP only (no passwords); codes land in Mailpit.
    const DEMO_ACCOUNTS = [
      { key: 'ADMIN', email: 'demo.admin@ogr.akdeniz.edu.tr', name: 'Kampüs Moderatör', dept: 'BM', role: 'MODERATOR' },
      { key: 'SUPERADMIN', email: 'demo.yonetici@ogr.akdeniz.edu.tr', name: 'Kampüs Yönetici', dept: 'BM', role: 'ADMIN' },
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
          displayName: maskDisplayName(account.name),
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
          moderationStatus: 'APPROVED',
          publishedAt: new Date(),
          submittedAt: new Date(),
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

  // Forum categories and sample topics (owned by Paket B from here on); needs the campus created above.
  await import('./seed-forum');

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
            // Synthetic demo photos are pre-approved; real uploads start PENDING (ADR-013).
            moderationStatus: 'APPROVED',
          },
        ],
        skipDuplicates: true,
      });
      uploadedCount += result.count;
    }
  }

  console.info(
    `Local campus, courses, six demo accounts, and ${SEED_LISTINGS.length} demo listings are ready (${uploadedCount} demo photo(s) uploaded to storage; ${SEED_LISTINGS.length - pendingImages.length} skipped as existing).`,
  );
} finally {
  await db.$disconnect();
}
