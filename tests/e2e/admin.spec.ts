import 'dotenv/config';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { PrismaClient, type UserRole } from '../../src/generated/prisma/client';
import { createSessionCookie } from '../helpers/admin-session';
import { E2E_BASE_URL, getE2eDatabaseUrl } from './helpers/env';

/**
 * Admin panel end to end. Sessions are written straight to the dedicated *_e2e database and sent as signed
 * cookies (no mailbox needed). Requires BETTER_AUTH_SECRET to match the server under test.
 */
const SECRET = process.env.BETTER_AUTH_SECRET ?? '';
const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';
const run = Date.now().toString(36);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
const EVIDENCE = process.env.ADMIN_EVIDENCE_DIR;

type Account = { id: string; cookie: string };
const accounts = {} as Record<'admin' | 'moderator' | 'member' | 'seller', Account>;
let reportReason = '';

async function makeAccount(role: UserRole, label: string, universityId: string): Promise<Account> {
  const user = await db.user.create({
    data: { name: `E2E ${label}`, email: `qa-admin-${label}-${run}@${CAMPUS_DOMAIN}`, emailVerified: true, role },
  });
  await db.profile.create({ data: { userId: user.id, universityId, displayName: `E2E ${label}`, emailVerifiedAt: new Date() } });
  return { id: user.id, cookie: await createSessionCookie(db, user.id, SECRET) };
}

async function signIn(context: BrowserContext, account: Account) {
  const [name, ...rest] = account.cookie.split('=');
  await context.addCookies([{ name, value: rest.join('='), url: E2E_BASE_URL, httpOnly: true, sameSite: 'Lax' }]);
}

/** The <details> keeps its open state across the post-action refresh, so only toggle it when closed. */
async function openActions(card: Locator) {
  if ((await card.locator('details[open]').count()) === 0) await card.getByText('İşlem yap').click();
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeAll(async () => {
  expect(SECRET.length, 'BETTER_AUTH_SECRET must be set').toBeGreaterThanOrEqual(32);
  const domain = await db.universityDomain.findUnique({ where: { domain: CAMPUS_DOMAIN } });
  expect(domain, 'campus must be bootstrapped (prisma/bootstrap-campus.ts or the e2e seed)').not.toBeNull();
  const universityId = domain!.universityId;
  accounts.admin = await makeAccount('ADMIN', 'admin', universityId);
  accounts.moderator = await makeAccount('MODERATOR', 'mod', universityId);
  accounts.member = await makeAccount('USER', 'member', universityId);
  accounts.seller = await makeAccount('USER', 'seller', universityId);
  const listing = await db.listing.create({
    data: {
      universityId,
      sellerId: accounts.seller.id,
      title: `Admin test kitabı ${run}`,
      description: 'Test',
      condition: 'GOOD',
      priceMode: 'FREE',
      priceKurus: 0,
      status: 'ACTIVE',
      moderationStatus: 'APPROVED',
      publishedAt: new Date(),
      submittedAt: new Date(),
    },
  });
  reportReason = `Bu ilan uygunsuz görünüyor (${run}).`;
  await db.report.create({ data: { universityId, reporterId: accounts.member.id, listingId: listing.id, reason: reportReason } });
  await db.accountDeletionRequest.create({ data: { userId: accounts.member.id, reason: 'Hesabımı kapatmak istiyorum.' } });
});

test.afterAll(async () => {
  await db.$disconnect();
});

test.describe('access control', () => {
  test('anonymous visitors are sent to the login page with a return path', async ({ page }) => {
    await page.goto('/yonetim/raporlar');
    await expect(page).toHaveURL(/\/giris\?next=/);
    expect(decodeURIComponent(new URL(page.url()).searchParams.get('next') ?? '')).toMatch(/^\/yonetim/);
  });

  test('an ordinary member gets a 404, not the panel', async ({ browser }) => {
    const context = await browser.newContext();
    await signIn(context, accounts.member);
    const page = await context.newPage();
    // The app streams from a root loading boundary, so the HTTP status stays 200; the not-found UI is what renders.
    await page.goto('/yonetim');
    await expect(page.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Yönetim menüsü' })).toHaveCount(0);
    await page.goto('/yonetim/raporlar');
    await expect(page.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toBeVisible();
    await expect(page.getByText('Raporlar', { exact: true })).toHaveCount(0);
    const api = await context.request.get('/api/admin/users');
    expect(api.status()).toBe(403);
    await context.close();
  });

  test('the admin API answers 401 without a session', async ({ request }) => {
    for (const route of ['stats', 'reports', 'users', 'listings', 'audit', 'deletion-requests']) {
      expect((await request.get(`/api/admin/${route}`)).status(), route).toBe(401);
    }
  });

  test('a moderator reaches the queue and the category list but sees a forbidden state on admin-only pages', async ({ browser }) => {
    const context = await browser.newContext();
    await signIn(context, accounts.moderator);
    const page = await context.newPage();
    await page.goto('/yonetim/raporlar');
    await expect(page.getByRole('heading', { name: 'Raporlar' })).toBeVisible();
    // Members add categories themselves, so moderators rename/archive them; adding via the admin form stays ADMIN-only.
    await expect(page.getByRole('link', { name: 'Kategoriler' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Silme talepleri' })).toHaveCount(0);
    await page.goto('/yonetim/kategoriler');
    await expect(page.getByRole('heading', { name: 'Forum kategorileri' })).toBeVisible();
    await expect(page.getByText('Yeni kategori ekle')).toHaveCount(0);
    await page.goto('/yonetim/silme-talepleri');
    await expect(page.getByText('Bu bölüm için yetkin yok')).toBeVisible();
    expect((await context.request.get('/api/admin/forum/categories')).status()).toBe(200);
    expect((await context.request.get('/api/admin/deletion-requests')).status()).toBe(403);
    await context.close();
  });
});

test.describe('moderation workflow', () => {
  test('a moderator takes a report into review and then resolves it', async ({ browser }) => {
    const context = await browser.newContext();
    await signIn(context, accounts.moderator);
    const page = await context.newPage();
    await page.goto('/yonetim/raporlar');
    const card = page.locator('article', { hasText: reportReason });
    await expect(card).toBeVisible();

    await openActions(card);
    await card.getByLabel('İşlem').selectOption('START_REVIEW');
    await card.getByLabel('Gerekçe').fill('İncelemeye alıyorum, ilan kontrol edilecek.');
    await card.getByRole('button', { name: 'İşlemi kaydet' }).click();
    await expect(card.getByText('İncelendi', { exact: false }).or(card.getByText('İnceleniyor'))).toBeVisible();

    await openActions(card);
    await card.getByLabel('İşlem').selectOption('RESOLVE_REPORT');
    await card.getByLabel('Gerekçe').fill('İnceledim, ilan düzeltildi, kapatıyorum.');
    await card.getByRole('button', { name: 'İşlemi kaydet' }).click();
    await expect(page.locator('article', { hasText: reportReason })).toHaveCount(0);

    await page.goto('/yonetim/raporlar?status=RESOLVED');
    await expect(page.locator('article', { hasText: reportReason })).toContainText('Bu rapor kapatıldı');
    await page.goto('/yonetim/denetim');
    await expect(page.getByText('Rapor çözüldü').first()).toBeVisible();
    await context.close();
  });

  test('an administrator sees real counts, categories and deletion requests', async ({ browser }) => {
    const context = await browser.newContext();
    await signIn(context, accounts.admin);
    const page = await context.newPage();
    await page.goto('/yonetim');
    await expect(page.getByRole('heading', { name: 'Yönetim özeti' })).toBeVisible();
    await expect(page.getByText('Açık silme talebi')).toBeVisible();
    await page.goto('/yonetim/kategoriler');
    await expect(page.getByRole('heading', { name: 'Forum kategorileri' })).toBeVisible();
    await expect(page.getByText('Yeni kategori ekle')).toBeVisible();
    await page.goto('/yonetim/silme-talepleri');
    await expect(page.getByText('Hesabımı kapatmak istiyorum.').first()).toBeVisible();
    await context.close();
  });
});

const PAGES = [
  ['ozet', '/yonetim'],
  ['raporlar', '/yonetim/raporlar?status=RESOLVED'],
  ['ilanlar', '/yonetim/ilanlar'],
  ['kullanicilar', '/yonetim/kullanicilar'],
  ['forum', '/yonetim/forum'],
  ['kategoriler', '/yonetim/kategoriler'],
  ['denetim', '/yonetim/denetim'],
  ['silme-talepleri', '/yonetim/silme-talepleri'],
] as const;

test.describe('responsive layout', () => {
  for (const [width, label] of [[360, '360'], [1440, '1440']] as const) {
    test(`pages stay usable at ${label}px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: width === 360 ? 780 : 900 } });
      await signIn(context, accounts.admin);
      const page = await context.newPage();
      for (const [name, url] of PAGES) {
        await page.goto(url);
        await expect(page.getByRole('navigation', { name: 'Yönetim menüsü' })).toBeVisible();
        await noHorizontalOverflow(page);
        if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, `admin-${name}-${label}.png`), fullPage: true });
      }
      await context.close();
    });
  }
});
