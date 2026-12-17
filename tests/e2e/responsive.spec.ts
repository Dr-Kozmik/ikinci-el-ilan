import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { E2E_BASE_URL } from './helpers/env';
import { isMinioAvailable } from './helpers/fixtures';
import { approveTargetViaAdminApi, signInStaff } from './helpers/moderation';

const ORIGIN = E2E_BASE_URL;
const SCREENSHOT_ROOT = path.resolve(process.cwd(), 'artifacts/e2e-screenshots');
const SHELL_EVIDENCE_DIR = path.resolve(process.cwd(), 'artifacts/e2e-evidence');

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

async function waitForPageSettled(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  // Wait for initial loading skeletons/spinners to resolve if present
  await page
    .locator('.animate-pulse, .campus-loading__spinner')
    .first()
    .waitFor({ state: 'hidden', timeout: 8_000 })
    .catch(() => {});
  // Eagerly trigger any below-the-fold lazy images so full-page screenshots capture loaded photos
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const pending = imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      img.loading = 'eager';
      img.scrollIntoView({ behavior: 'instant', block: 'center' });
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 5_000);
      });
    });
    await Promise.all(pending);
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // Small settle delay for layout & fonts
  await page.waitForTimeout(200);
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string, width: number) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${routeLabel} at width ${width}px (scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe('Responsive visual capture and layout invariants', () => {
  test('captures key screens across 360/390/768/1024/1440 with zero horizontal overflow and usable mobile keyboard chat', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);

    for (const { width } of VIEWPORTS) {
      await mkdir(path.join(SCREENSHOT_ROOT, String(width)), { recursive: true });
    }

    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const guestContext = await browser.newContext(baseOptions);
    const sellerContext = await browser.newContext(baseOptions);
    const buyerContext = await browser.newContext(baseOptions);
    const adminContext = await browser.newContext(baseOptions);

    try {
      await signInStaff(adminContext, { displayName: 'Responsive Yönetici' });
      const guestPage = await guestContext.newPage();
      const sellerPage = await sellerContext.newPage();
      const buyerPage = await buyerContext.newPage();

      // Authenticate Seller & Buyer via real OTP so every protected screen has real synthetic data
      await loginWithOtp(sellerPage, {
        email: makeSyntheticEmail('resp-seller'),
        displayName: 'Selin Aksoy',
        departmentName: 'Makine Mühendisliği',
      });
      await loginWithOtp(buyerPage, {
        email: makeSyntheticEmail('resp-buyer'),
        displayName: 'Kerem Aydın',
        departmentName: 'Makine Mühendisliği',
      });

      // Seed one real published listing, conversation, offer, and message
      const metaRes = await sellerPage.request.get('/api/metadata');
      expect(metaRes.status()).toBe(200);
      const meta = (await metaRes.json()) as {
        courses: { id: string; name: string }[];
      };
      const termoCourse = meta.courses.find((c) => c.name.includes('Termodinamik'));

      const draftRes = await sellerPage.request.post('/api/listings', {
        headers: { Origin: ORIGIN },
        data: {
          title: 'Termodinamik II — Responsive Örnek',
          description: 'Temiz kullanılmış ders kitabı, responsive ekran görüntüsü ve düzen kontrolü.',
          condition: 'LIKE_NEW',
          priceMode: 'SWAP',
          courseId: termoCourse?.id ?? null,
        },
      });
      expect(draftRes.status()).toBe(200);
      const listing = (await draftRes.json()) as { id: string };

      if (await isMinioAvailable()) {
        const photoBytes = await readFile(
          path.resolve(process.cwd(), 'public/assets/demo/termodinamik-2.webp'),
        );
        const imgRes = await sellerPage.request.post(`/api/listings/${listing.id}/images`, {
          headers: { Origin: ORIGIN },
          multipart: {
            file: {
              name: 'termodinamik-2.webp',
              mimeType: 'image/webp',
              buffer: photoBytes,
            },
          },
        });
        expect(imgRes.status()).toBe(200);
      }

      const pubRes = await sellerPage.request.post(`/api/listings/${listing.id}/publish`, {
        headers: { Origin: ORIGIN },
        data: {},
      });
      expect(pubRes.status()).toBe(200);
      await approveTargetViaAdminApi(adminContext, { target: 'LISTING', targetId: listing.id });

      const convRes = await buyerPage.request.post('/api/conversations', {
        headers: { Origin: ORIGIN },
        data: { listingId: listing.id },
      });
      expect(convRes.status()).toBe(200);
      const conv = (await convRes.json()) as { id: string };

      const offerRes = await buyerPage.request.post(`/api/conversations/${conv.id}/offers`, {
        headers: { Origin: ORIGIN },
        data: { clientOfferId: crypto.randomUUID() },
      });
      expect(offerRes.status()).toBe(200);

      const msgRes = await buyerPage.request.post(`/api/conversations/${conv.id}/messages`, {
        headers: { Origin: ORIGIN },
        data: {
          body: 'Merhaba, kitap hala müsait mi? Kütüphane önünde buluşabiliriz.',
          clientMessageId: crypto.randomUUID(),
        },
      });
      expect(msgRes.status()).toBe(200);

      const screens: {
        name: string;
        route: string;
        page: Page;
      }[] = [
        { name: 'home', route: '/', page: guestPage },
        { name: 'giris', route: '/giris', page: guestPage },
        { name: 'kesfet', route: '/kesfet', page: sellerPage },
        { name: 'ilan-detay', route: `/ilan/${listing.id}`, page: buyerPage },
        { name: 'ilan-yeni', route: '/ilan/yeni', page: sellerPage },
        { name: 'mesajlar', route: '/mesajlar', page: sellerPage },
        { name: 'mesajlar-detay', route: `/mesajlar/${conv.id}`, page: sellerPage },
        { name: 'bildirimler', route: '/bildirimler', page: sellerPage },
        { name: 'profil', route: '/profil', page: sellerPage },
        { name: 'ilanlarim', route: '/ilanlarim', page: sellerPage },
        { name: 'ayarlar', route: '/ayarlar', page: sellerPage },
      ];

      for (const vp of VIEWPORTS) {
        await guestPage.setViewportSize(vp);
        await sellerPage.setViewportSize(vp);
        await buyerPage.setViewportSize(vp);

        for (const screen of screens) {
          await screen.page.goto(screen.route);
          await waitForPageSettled(screen.page);
          await assertNoHorizontalOverflow(screen.page, screen.route, vp.width);

          const outPath = path.join(SCREENSHOT_ROOT, String(vp.width), `${screen.name}.png`);
          await screen.page.screenshot({
            path: outPath,
            fullPage: screen.name !== 'mesajlar-detay',
          });
        }
      }

      // Mobile virtual keyboard check: chat at 390x450 must keep composer visible & inside viewport
      await sellerPage.setViewportSize({ width: 390, height: 844 });
      await sellerPage.goto(`/mesajlar/${conv.id}`);
      await waitForPageSettled(sellerPage);

      const composer = sellerPage.locator('#campus-chat-input');
      await expect(composer).toBeVisible();

      // Shrink viewport height to 450px to simulate virtual keyboard opening
      await sellerPage.setViewportSize({ width: 390, height: 450 });
      await composer.focus();
      await sellerPage.waitForTimeout(200);

      await assertNoHorizontalOverflow(sellerPage, `/mesajlar/${conv.id} (keyboard)`, 390);
      await expect(composer).toBeVisible();
      // Keyboard open: the bottom tab bar must not float above the keyboard / composer.
      await expect(sellerPage.locator('html')).toHaveAttribute('data-keyboard-open', 'true');
      await expect(sellerPage.locator('.campus-bottom-nav')).toBeHidden();

      const box = await composer.boundingBox();
      expect(box, 'Composer input must have a bounding box at 390x450').not.toBeNull();
      if (box) {
        expect(box.y, `Composer top (${box.y}) must be >= 0`).toBeGreaterThanOrEqual(0);
        expect(
          box.y + box.height,
          `Composer bottom (${box.y + box.height}) must be inside 450px viewport`,
        ).toBeLessThanOrEqual(450);
        expect(box.x, `Composer left (${box.x}) must be >= 0`).toBeGreaterThanOrEqual(0);
        expect(
          box.x + box.width,
          `Composer right (${box.x + box.width}) must be inside 390px viewport`,
        ).toBeLessThanOrEqual(390);

        // Verify composer center is not occluded by fixed bottom nav or another overlay
        const topElementId = await sellerPage.evaluate(
          ({ x, y }) => document.elementFromPoint(x, y)?.id ?? null,
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        );
        expect(topElementId).toBe('campus-chat-input');
      }

      await sellerPage.screenshot({
        path: path.join(SCREENSHOT_ROOT, '390', 'mesajlar-detay-keyboard.png'),
        fullPage: false,
      });

      // Keyboard closed again: the tab bar comes back.
      await composer.blur();
      await sellerPage.setViewportSize({ width: 390, height: 844 });
      await expect(sellerPage.locator('html')).not.toHaveAttribute('data-keyboard-open', 'true');
      await expect(sellerPage.locator('.campus-bottom-nav')).toBeVisible();
    } finally {
      await guestContext.close();
      await sellerContext.close();
      await buyerContext.close();
      await adminContext.close();
    }
  });
});

test.describe('Mobile shell navigation (Forum tab, heart and bell in the header)', () => {
  for (const width of [360, 390]) {
    test(`${width}px: five bottom tabs with Forum, header heart and bell, 44px targets, no overflow`, async ({ browser }) => {
      const { signInSynthetic } = await import('./helpers/session');
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        isMobile: true,
        hasTouch: true,
        locale: 'tr-TR',
      });
      try {
        await signInSynthetic(context);
        const page = await context.newPage();
        const consoleProblems: string[] = [];
        page.on('console', (message) => {
          if (message.type() === 'error') consoleProblems.push(message.text());
        });
        await page.goto('/kesfet');
        const bottom = page.getByRole('navigation', { name: 'Ana menü' });
        await expect(bottom).toBeVisible();
        const tabs = bottom.getByRole('link');
        await expect(tabs).toHaveText(['Keşfet', 'Forum', 'İlan paylaş', 'Mesajlar', 'Profil']);
        await expect(bottom.getByRole('link', { name: 'Favoriler' })).toHaveCount(0);

        const header = page.getByRole('navigation', { name: 'Hesap ve ilanlar' });
        const heart = header.getByRole('link', { name: 'Favoriler' });
        const bell = header.getByRole('link', { name: 'Bildirimler' });
        await expect(heart).toBeVisible();
        await expect(bell).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Ana bağlantılar' })).toBeHidden();

        await page.waitForLoadState('networkidle');
        for (const target of [...(await tabs.all()), heart, bell]) {
          await expect(target).toBeVisible();
          const box = await target.boundingBox();
          expect(box, 'target must be rendered').not.toBeNull();
          expect(box!.height).toBeGreaterThanOrEqual(44);
          expect(box!.width).toBeGreaterThanOrEqual(44);
        }
        await assertNoHorizontalOverflow(page, '/kesfet (shell)', width);
        await mkdir(SHELL_EVIDENCE_DIR, { recursive: true });
        await page.screenshot({ path: path.join(SHELL_EVIDENCE_DIR, `shell-mobile-${width}.png`) });

        await bottom.getByRole('link', { name: 'Forum' }).click();
        await page.waitForURL(/\/forum/);
        await assertNoHorizontalOverflow(page, '/forum (shell)', width);
        expect(consoleProblems.filter((text) => /Content Security Policy|CSP/i.test(text))).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test('desktop header shows primary nav and member actions', async ({ browser }) => {
    const { signInSynthetic } = await import('./helpers/session');
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'tr-TR' });
    try {
      await signInSynthetic(context);
      const page = await context.newPage();
      await page.goto('/kesfet');
      const primary = page.getByRole('navigation', { name: 'Ana bağlantılar' });
      await expect(primary.getByRole('link', { name: 'Ana Sayfa' })).toBeVisible();
      await expect(primary.getByRole('link', { name: 'Keşfet' })).toBeVisible();
      await expect(primary.getByRole('link', { name: 'Forum' })).toBeVisible();
      const header = page.getByRole('navigation', { name: 'Hesap ve ilanlar' });
      await expect(header.getByRole('link', { name: 'İlan paylaş' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Favoriler' })).toBeVisible();
      await expect(header.getByRole('link', { name: /Mesajlar/ })).toBeVisible();
      await expect(header.getByRole('link', { name: /Bildirimler/ })).toBeVisible();
      await assertNoHorizontalOverflow(page, '/kesfet desktop', 1280);
      await mkdir(SHELL_EVIDENCE_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHELL_EVIDENCE_DIR, 'shell-desktop-1280.png') });
    } finally {
      await context.close();
    }
  });
});

test.describe('Mobile keyboard hides the bottom tab bar', () => {
  for (const route of ['/forum', '/kesfet', '/giris']) {
    test(`390px ${route}: focusing a text field hides the tab bar, blurring restores it`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route);
      await waitForPageSettled(page);
      const nav = page.locator('.campus-bottom-nav');
      // The first visible text field (the header search on /kesfet, form fields elsewhere); hidden drawer inputs are skipped.
      const field = page
        .locator('input[type="search"]:visible, input[type="text"]:visible, input[type="email"]:visible, input:not([type]):visible')
        .first();
      if ((await nav.count()) === 0 || (await field.count()) === 0) test.skip(true, `${route} has no tab bar or text field`);
      await expect(nav).toBeVisible();
      await field.click();
      await expect(field).toBeFocused();
      // Simulate the on-screen keyboard shrinking the visual viewport, then scroll as users do.
      await page.setViewportSize({ width: 390, height: 460 });
      await page.mouse.wheel(0, -400);
      await expect(page.locator('html')).toHaveAttribute('data-keyboard-open', 'true');
      await expect(nav).toBeHidden();
      await field.blur();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(nav).toBeVisible();
    });
  }

  test('1280px: desktop never marks the keyboard as open', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/giris');
    await page.locator('main input:visible').first().click();
    await expect(page.locator('html')).not.toHaveAttribute('data-keyboard-open', 'true');
  });
});
