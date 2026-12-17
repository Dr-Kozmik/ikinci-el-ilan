import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { getE2eDatabaseUrl } from './helpers/env';

/**
 * Guest browsing (ADR-012): signed-out visitors browse /kesfet and /ilan/[id]; every write control is replaced by
 * a login CTA and the API keeps answering 401 for writes. Synthetic data only.
 */
const EVIDENCE = path.resolve(process.cwd(), 'artifacts/e2e-evidence');
const run = randomUUID().slice(0, 8);
const activeTitle = `Gezgin Kitap ${run}`;
const draftTitle = `Taslak Kitap ${run}`;
let activeId = '';
let draftId = '';
let sellerId = '';

test.beforeAll(async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
  try {
    const campus = await db.university.findFirstOrThrow({ orderBy: { slug: 'asc' }, select: { id: true } });
    const seller = await db.user.create({
      data: {
        name: 'Misafir Satıcı',
        email: `guest-${run}@ogr.akdeniz.edu.tr`,
        emailVerified: true,
        profile: { create: { universityId: campus.id, displayName: 'Mehmet S.', emailVerifiedAt: new Date() } },
      },
      select: { id: true },
    });
    sellerId = seller.id;
    const base = {
      universityId: campus.id, sellerId, description: 'Temiz, not alınmamış nüsha.', condition: 'GOOD' as const,
      priceMode: 'SWAP' as const, priceKurus: 0,
    };
    activeId = (await db.listing.create({
      data: { ...base, title: activeTitle, status: 'ACTIVE', moderationStatus: 'APPROVED', publishedAt: new Date(), submittedAt: new Date() },
      select: { id: true },
    })).id;
    draftId = (await db.listing.create({ data: { ...base, title: draftTitle, status: 'DRAFT' }, select: { id: true } })).id;
  } finally {
    await db.$disconnect();
  }
});

function trackProblems(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => {
    if (response.status() === 401) problems.push(`401 ${response.url()}`);
  });
  return problems;
}

const ignorable = (text: string) => /favicon|Download the React DevTools/i.test(text);

test.describe('Guest browsing', () => {
  test('explore and detail render for a guest without 401s; write controls become login CTAs', async ({ page }) => {
    await mkdir(EVIDENCE, { recursive: true });
    const problems = trackProblems(page);

    await page.goto('/kesfet');
    expect(new URL(page.url()).pathname).toBe('/kesfet');
    await expect(page.getByRole('link', { name: activeTitle })).toBeVisible();
    await expect(page.getByText(draftTitle)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Favori/ })).toHaveCount(0);
    await expect(page.getByTestId('guest-cta')).toContainText('giriş yap');
    // Desktop guest header shows sign-in/register and primary navigation (Spec §2), with zero 401s.
    await expect(page.getByRole('navigation', { name: 'Ana bağlantılar' }).getByRole('link', { name: 'Keşfet' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Hesap ve ilanlar' }).getByRole('link', { name: 'Giriş yap' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Hesap ve ilanlar' }).getByRole('link', { name: 'Kayıt ol' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Hesap ve ilanlar' }).getByRole('link', { name: 'İlan paylaş' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: path.join(EVIDENCE, 'guest-kesfet-1440.png'), fullPage: true });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.screenshot({ path: path.join(EVIDENCE, 'guest-kesfet-360.png'), fullPage: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: activeTitle }).click();
    await page.waitForURL(new RegExp(`/ilan/${activeId}$`));
    await expect(page.getByRole('heading', { level: 1, name: activeTitle })).toBeVisible();
    await expect(page.getByText('Mehmet S.')).toBeVisible();
    for (const label of [/Mesaj gönder/, /Talip ol(?!mak)/, /^Kaydet/, /İlanı bildir/, /İlanı düzenle/]) {
      await expect(page.getByRole('button', { name: label })).toHaveCount(0);
    }
    await expect(page.getByRole('main').locator('a[href^="/profil"]')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.join(EVIDENCE, 'guest-ilan-1440.png'), fullPage: true });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.screenshot({ path: path.join(EVIDENCE, 'guest-ilan-360.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    const cta = page.getByTestId('guest-cta').getByRole('link', { name: 'Giriş yap' });
    await expect(cta).toHaveAttribute('href', `/giris?next=${encodeURIComponent(`/ilan/${activeId}`)}`);
    await cta.click();
    await page.waitForURL(/\/giris\?next=/);
    expect(new URL(page.url()).searchParams.get('next')).toBe(`/ilan/${activeId}`);
    await expect(page.getByRole('heading', { name: 'Kampüse giriş' })).toBeVisible();

    expect(problems.filter((text) => !ignorable(text))).toEqual([]);
  });

  test('a draft or unknown listing is a plain not-found for a guest, not a login redirect', async ({ page }) => {
    for (const id of [draftId, 'abc123']) {
      await page.goto(`/ilan/${id}`);
      await expect(page.getByRole('main').getByRole('alert')).toContainText(/bulunamadı/i);
      expect(new URL(page.url()).pathname).toBe(`/ilan/${id}`);
    }
  });

  test('guest API: reads work and never leak, writes answer 401', async ({ request }) => {
    const list = await request.get('/api/listings');
    expect(list.status()).toBe(200);
    const body = (await list.json()) as { items: { id: string }[] };
    expect(body.items.map((item) => item.id)).toContain(activeId);
    expect(body.items.map((item) => item.id)).not.toContain(draftId);

    const detail = await request.get(`/api/listings/${activeId}`);
    expect(detail.status()).toBe(200);
    const text = await detail.text();
    expect(text).not.toContain(sellerId);
    expect(text).not.toContain('@ogr.akdeniz.edu.tr');
    for (const key of ['isOwner', 'isFavorite', 'canMessage', 'sellerId']) expect(text).not.toContain(key);
    expect((await request.get(`/api/listings/${draftId}`)).status()).toBe(404);
    expect((await request.get('/api/metadata')).status()).toBe(200);

    const origin = { Origin: new URL(list.url()).origin };
    expect((await request.put(`/api/favorites/${activeId}`, { headers: origin, data: { favorite: true } })).status()).toBe(401);
    expect((await request.post('/api/conversations', { headers: origin, data: { listingId: activeId } })).status()).toBe(401);
    expect((await request.post('/api/listings', { headers: origin, data: { title: 'x' } })).status()).toBe(401);
    expect((await request.get('/api/me/listings')).status()).toBe(401);
  });

  test('member-only pages show the in-page login card to guests instead of redirecting', async ({ page }) => {
    for (const target of ['/ilan/yeni', '/mesajlar', '/kaydedilenler', '/bildirimler', '/profil', `/ilan/${activeId}/duzenle`]) {
      await page.goto(target);
      expect(new URL(page.url()).pathname).toBe(target);
      await expect(page.getByTestId('login-required')).toBeVisible();
    }
  });
});
