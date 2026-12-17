import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { getE2eDatabaseUrl } from './helpers/env';
import { signInSynthetic } from './helpers/session';

const INFO_ROUTES = [
  { href: '/hakkimizda', heading: /Hakkımızda/i },
  { href: '/nasil-calisir', heading: /Nasıl çalışır/i },
  { href: '/sss', heading: /Sıkça sorulan sorular/i },
  { href: '/iletisim', heading: /İletişim/i },
  { href: '/topluluk-kurallari', heading: /Topluluk kuralları/i },
  { href: '/gizlilik', heading: /Gizlilik politikası/i },
  { href: '/kullanim-kosullari', heading: /Kullanım koşulları/i },
] as const;

const COPY_AUDIT_ROUTES = [
  '/',
  '/kesfet',
  '/hakkimizda',
  '/nasil-calisir',
  '/sss',
  '/iletisim',
  '/forum',
] as const;

const FORBIDDEN_COPY = /takas|satış|satıl|fiyat|pazarlık|ikinci el/i;

const RESPONSIVE_WIDTHS = [360, 390, 768, 1440] as const;

const run = randomUUID().slice(0, 8);
const approvedTitle = `Akademik Dayanışma Notu ${run}`;
const pendingTitle = `Onaysız Bekleyen Materyal ${run}`;
let approvedId = '';
let pendingId = '';
let sellerId = '';

test.beforeAll(async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
  try {
    const campus = await db.university.findFirstOrThrow({ orderBy: { slug: 'asc' }, select: { id: true } });
    const seller = await db.user.create({
      data: {
        name: 'Dalga İki Paylaşımcı',
        email: `wave2-${run}@ogr.akdeniz.edu.tr`,
        emailVerified: true,
        profile: { create: { universityId: campus.id, displayName: 'D**** P****', emailVerifiedAt: new Date() } },
      },
      select: { id: true },
    });
    sellerId = seller.id;
    const now = new Date(Date.now() + 60_000);
    approvedId = (
      await db.listing.create({
        data: {
          universityId: campus.id,
          sellerId,
          category: 'NOTES',
          materialType: 'PHYSICAL',
          title: approvedTitle,
          description: 'Mühendislik dersi için düzenli el yazısı ders notları.',
          condition: 'GOOD',
          priceMode: 'FREE',
          priceKurus: 0,
          status: 'ACTIVE',
          moderationStatus: 'APPROVED',
          publishedAt: now,
          submittedAt: now,
        },
        select: { id: true },
      })
    ).id;
    pendingId = (
      await db.listing.create({
        data: {
          universityId: campus.id,
          sellerId,
          category: 'BOOK',
          materialType: 'PHYSICAL',
          title: pendingTitle,
          description: 'Henüz yönetici onayından geçmemiş ders kitabı.',
          condition: 'LIKE_NEW',
          priceMode: 'FREE',
          priceKurus: 0,
          status: 'ACTIVE',
          moderationStatus: 'PENDING',
          submittedAt: now,
        },
        select: { id: true },
      })
    ).id;
  } finally {
    await db.$disconnect();
  }
});

test.afterAll(async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
  try {
    await db.listing.deleteMany({ where: { id: { in: [approvedId, pendingId].filter(Boolean) } } });
    if (sellerId) {
      await db.profile.deleteMany({ where: { userId: sellerId } });
      await db.user.deleteMany({ where: { id: sellerId } });
    }
  } finally {
    await db.$disconnect();
  }
});

test.describe('Kampüs360 Wave 2 — Home, categories, info pages, footer, and copy invariants', () => {
  test('home page renders real approved latest listings, excludes pending/synthetic items, and slider controls work', async ({
    page,
  }) => {
    await page.goto('/');

    // Exactly one h1 on the page with the academic solidarity slogan
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sende durmasın, geleceğe ulaşsın.');

    // Slider controls work and maintain single h1
    await page.getByRole('button', { name: 'Sonraki slayt' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bilgini bir sonraki nesle aktar.');

    const pauseBtn = page.getByRole('button', { name: /^(Duraklat|Oynat)$/i });
    await expect(pauseBtn).toBeVisible();
    await pauseBtn.click();

    // Real approved listing is visible with a real detail link; pending and old synthetic sample cards are not
    await expect(page.getByRole('heading', { name: 'Son ilanlar' })).toBeVisible();
    await expect(page.getByRole('link', { name: approvedTitle })).toHaveAttribute(
      'href',
      `/ilan/${encodeURIComponent(approvedId)}`,
    );
    await expect(page.getByText(pendingTitle)).toHaveCount(0);
    await expect(page.getByText('Örnek ilanlar')).toHaveCount(0);
    await expect(page.locator('a[href^="/ilan/sample-"]')).toHaveCount(0);

    // How it works explicitly clarifies approval flow
    await expect(page.getByText(/onaya göndermektir/i).first()).toBeVisible();
  });

  test('clicking a category card on home opens Keşfet with the matching category filter active', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Ders notları/i }).first().click();
    await page.waitForURL(/\/kesfet\?kategori=ders-notlari/);
    await expect(page.getByRole('link', { name: approvedTitle })).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: /Dijital kaynaklar/i }).first().click();
    await page.waitForURL(/\/kesfet\?kategori=dijital-kaynaklar/);
    await expect(page.getByText(/Dosya türü/i).first()).toBeVisible();
  });

  test('all footer links and info pages return 200, 404 renders redesigned state, and no overflow at 360/390/768/1440', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await expect(footer).toBeVisible();
    await expect(footer).toContainText('Akdeniz Üniversitesi');

    const footerLinks = footer.getByRole('navigation').getByRole('link');
    const hrefs = await footerLinks.evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(hrefs).toEqual(INFO_ROUTES.map((item) => item.href));

    for (const item of INFO_ROUTES) {
      const res = await request.get(item.href);
      expect(res.status(), `GET ${item.href}`).toBe(200);
      await page.goto(item.href);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(item.heading);
    }

    // Verify 404 page
    const missingRes = await request.get('/bu-sayfa-kesinlikle-yok-404');
    expect(missingRes.status()).toBe(404);
    await page.goto('/bu-sayfa-kesinlikle-yok-404');
    await expect(page.getByRole('heading', { level: 1, name: /Bu sayfa bulunamadı/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Ana sayfaya dön/i })).toHaveAttribute('href', '/');

    // Responsive overflow check across 360/390/768/1440 on home + key info pages
    for (const width of RESPONSIVE_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/', '/hakkimizda', '/sss', '/gizlilik']) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${route} @${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('visible text across public pages contains no forbidden swap/sale/price copy', async ({ page }) => {
    for (const route of COPY_AUDIT_ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const visibleText = await page.evaluate(() => document.body.innerText);
      const match = visibleText.match(FORBIDDEN_COPY);
      expect(match, `Forbidden copy found on ${route}: ${match?.[0] ?? ''}`).toBeNull();
    }
  });

  test('signed-in member sees real unread notification count in header', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'tr-TR' });
    const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
    try {
      const { userId } = await signInSynthetic(context);
      await db.notification.create({
        data: {
          userId,
          type: 'MODERATION',
          title: 'İlanın onaylandı',
          body: 'Test bildirimi okunmamış sayacı için oluşturuldu.',
          href: '/profil/ilanlarim',
        },
      });
      const page = await context.newPage();
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const statusRes = await page.request.get('/api/header-status');
      expect(statusRes.status()).toBe(200);
      const statusBody = (await statusRes.json()) as { authenticated: boolean; unreadNotifications: number };
      expect(statusBody.authenticated).toBe(true);
      expect(statusBody.unreadNotifications).toBeGreaterThanOrEqual(1);
      await expect(
        page.getByRole('navigation', { name: 'Hesap ve ilanlar' }).getByRole('link', { name: /Bildirimler.*okunmamış/i }),
      ).toBeVisible();
    } finally {
      await db.$disconnect();
      await context.close();
    }
  });
});
