import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { E2E_BASE_URL } from './helpers/env';
import { listMailpitMessageIdsFor, waitForOtpCode } from './helpers/mailpit';

const ORIGIN = E2E_BASE_URL;

test.describe('Security and auth policy checks', () => {
  test('rejects non-university email domains in UI and API', async ({ page, request }) => {
    await page.goto('/kayit');
    await page.getByLabel('Üniversite e-postası').fill('ogrenci@gmail.com');
    await page.getByRole('button', { name: 'Kod gönder' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText('@ogr.akdeniz.edu.tr');
    expect(new URL(page.url()).pathname).toBe('/kayit');

    const apiResponse = await request.post('/api/auth/email-otp/send-verification-otp', {
      headers: { Origin: ORIGIN },
      data: { email: 'ogrenci@gmail.com', type: 'sign-in' },
    });
    expect(apiResponse.status()).toBe(400);
    const body = (await apiResponse.json()) as { code: string };
    expect(body.code).toBe('INVALID_INPUT');
  });

  test('rejects wrong OTP code, accepts valid code once, and rejects reused code', async ({
    page,
    request,
  }) => {
    const email = makeSyntheticEmail('sec-otp');
    const existingIds = await listMailpitMessageIdsFor(email);

    await page.goto('/kayit');
    await page.getByLabel('Üniversite e-postası').fill(email);
    await page.getByRole('button', { name: 'Kod gönder' }).click();
    await page.waitForURL(/\/dogrula/, { timeout: 15_000 });

    const { code } = await waitForOtpCode(email, { excludeIds: existingIds });
    const wrongCode = code === '000000' ? '111111' : '000000';

    // Wrong OTP code must fail
    await page.getByLabel('6 haneli doğrulama kodu').fill(wrongCode);
    await page.getByRole('button', { name: 'E-postamı doğrula' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      /Kod geçersiz ya da süresi dolmuş/i,
    );
    expect(new URL(page.url()).pathname).toBe('/dogrula');

    // Correct OTP code succeeds
    await page.getByLabel('6 haneli doğrulama kodu').fill(code);
    await page.getByRole('button', { name: 'E-postamı doğrula' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/dogrula'), { timeout: 15_000 });

    if (new URL(page.url()).pathname.startsWith('/profil/olustur')) {
      await page.getByLabel('Adın ve soyadın').fill('Güvenlik Testi');
      await page.getByLabel('Şifre', { exact: true }).fill('E2e unique campus password 123!');
      await page.getByLabel('Şifre tekrar', { exact: true }).fill('E2e unique campus password 123!');
      await page.getByRole('button', { name: 'Profilimi oluştur ve devam et' }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/profil/olustur'), {
        timeout: 15_000,
      });
    }

    // Reusing the already redeemed OTP code must fail (single-use / invalidated)
    const reuseRes = await request.post('/api/auth/sign-in/email-otp', {
      headers: { Origin: ORIGIN },
      data: { email, otp: code },
    });
    expect(reuseRes.status()).toBe(400);
    const reuseBody = (await reuseRes.json()) as { code: string; message: string };
    expect(reuseBody.code).toBe('CODE_INVALID');
    expect(reuseBody.message).toMatch(/geçersiz|süresi dolmuş/i);
  });

  test('enforces rate limit (429 and UI alert) on repeated OTP requests', async ({
    page,
    request,
  }) => {
    const email = makeSyntheticEmail('sec-rate');

    // First OTP send succeeds
    const first = await request.post('/api/auth/email-otp/send-verification-otp', {
      headers: { Origin: ORIGIN },
      data: { email, type: 'sign-in' },
    });
    expect(first.status()).toBe(200);

    // Immediate second request via /giris hits per-address resend throttle -> 429 + UI message
    await page.goto('/kayit');
    await page.getByLabel('Üniversite e-postası').fill(email);

    const [secondResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/auth/email-otp/send-verification-otp') &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Kod gönder' }).click(),
    ]);

    expect(secondResponse.status()).toBe(429);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      /Çok fazla deneme|tekrar dene/i,
    );
  });

  test('blocks POST APIs with wrong or missing Origin header (CSRF 403)', async ({
    browser,
    request,
  }, testInfo) => {
    // 1. Public auth POST with wrong Origin -> 403
    const authWrongOrigin = await request.post('/api/auth/email-otp/send-verification-otp', {
      headers: { Origin: 'https://evil.example' },
      data: { email: makeSyntheticEmail('sec-csrf-unauth'), type: 'sign-in' },
    });
    expect(authWrongOrigin.status()).toBe(403);
    const authBody = (await authWrongOrigin.json()) as { code: string };
    expect(authBody.code).toBe('INVALID_ORIGIN');

    // 2. Authenticated POST API with wrong Origin and missing Origin -> 403
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
    });
    try {
      const page = await context.newPage();
      await loginWithOtp(page, {
        email: makeSyntheticEmail('sec-csrf-auth'),
        displayName: 'CSRF Testi',
      });

      const wrongOriginListing = await page.request.post('/api/listings', {
        headers: { Origin: 'https://attacker.invalid' },
        data: {},
      });
      expect(wrongOriginListing.status()).toBe(403);
      const wrongBody = (await wrongOriginListing.json()) as { code: string };
      expect(wrongBody.code).toBe('INVALID_ORIGIN');

      const missingOriginListing = await page.request.post('/api/listings', {
        data: {},
      });
      expect(missingOriginListing.status()).toBe(403);
      const missingBody = (await missingOriginListing.json()) as { code: string };
      expect(missingBody.code).toBe('INVALID_ORIGIN');
    } finally {
      await context.close();
    }
  });
});

test.describe('Platform hardening (headers, redirects, crawlers)', () => {
  test('sends CSP, COOP, nosniff and frame protection', async ({ request }) => {
    const response = await request.get('/');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['strict-transport-security']).toContain('max-age=');
  });

  test('landing page runs under the CSP without console or CSP errors', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Kampüs360 ana sayfa' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(problems.filter((text) => !/favicon|Download the React DevTools/i.test(text))).toEqual([]);
  });

  // Member pages no longer redirect signed-out visitors: they render the normal shell (same navigation for everyone)
  // with an in-page login card (ADR-012, components/login-required.tsx). /kesfet and /ilan/[id] are guest-readable
  // (see guest.spec.ts); the full guest-gate matrix at 360/1440 lives in guest-gates.spec.ts.
  for (const path of ['/kaydedilenler', '/ilan/yeni', '/ilan/abc123/duzenle', '/mesajlar', '/bildirimler', '/profil', '/profil/abc123', '/ayarlar', '/forum/yeni']) {
    test(`guest sees the login card (no redirect, no member data) on ${path}`, async ({ page }) => {
      await page.goto(path);
      expect(new URL(page.url()).pathname).toBe(path);
      const gate = page.getByTestId('login-required');
      await expect(gate.getByRole('heading', { level: 1 })).toContainText('giriş yap');
      await expect(gate.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', `/giris?next=${encodeURIComponent(path)}`);
      await expect(page.locator('nav[aria-label="Ana menü"] a[href="/mesajlar"]')).toBeAttached();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    });
  }

  for (const path of ['/kesfet', '/kesfet?q=termo+2', '/ilan/abc123']) {
    test(`guest is NOT redirected from ${path} (ADR-012 read access)`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
      expect(new URL(page.url()).pathname).not.toBe('/kayit');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    });
  }

  test('/ilanlarim forwards to the canonical /profil/ilanlarim (guest then sees the login card)', async ({ page }) => {
    await page.goto('/ilanlarim?status=RESERVED');
    await page.waitForURL(/\/profil\/ilanlarim/);
    await expect(page.getByTestId('login-required').getByRole('link', { name: 'Giriş yap' }))
      .toHaveAttribute('href', `/giris?next=${encodeURIComponent('/profil/ilanlarim')}`);
  });

  test('robots.txt hides member routes, sitemap lists only static public pages', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Disallow: /kesfet');
    expect(robots).toContain('Disallow: /forum');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap:');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap.match(/<loc>/g)).toHaveLength(8);
    expect(sitemap).not.toMatch(/\/ilan\/|\/forum\//);
    expect((await request.get('/manifest.webmanifest')).status()).toBe(200);
    expect((await request.get('/icon.svg')).status()).toBe(200);
  });

  test('upload without Content-Length is cut off at 8 MB with 413 (needs a session)', async ({ browser }) => {
    const { signInSynthetic } = await import('./helpers/session');
    const context = await browser.newContext({ baseURL: ORIGIN });
    try {
      await signInSynthetic(context);
      const status = await context.request.fetch('/api/listings/anything/images', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'content-type': 'multipart/form-data; boundary=x' },
        // Playwright sets Content-Length for buffers; the unit tests cover the header-less stream. 9 MB declared here.
        data: Buffer.alloc(9 * 1024 * 1024),
      });
      expect(status.status()).toBe(413);
      expect((await status.json()).message).toContain('8 MB');
    } finally {
      await context.close();
    }
  });
});
