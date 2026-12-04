import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { E2E_BASE_URL } from './helpers/env';
import { listMailpitMessageIdsFor, waitForOtpCode } from './helpers/mailpit';

const ORIGIN = E2E_BASE_URL;

test.describe('Security and auth policy checks', () => {
  test('rejects non-university email domains in UI and API', async ({ page, request }) => {
    await page.goto('/giris');
    await page.getByLabel('Üniversite e-postası').fill('ogrenci@gmail.com');
    await page.getByRole('button', { name: 'Kod gönder' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText('@ogr.akdeniz.edu.tr');
    expect(new URL(page.url()).pathname).toBe('/giris');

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

    await page.goto('/giris');
    await page.getByLabel('Üniversite e-postası').fill(email);
    await page.getByRole('button', { name: 'Kod gönder' }).click();
    await page.waitForURL(/\/dogrula/, { timeout: 15_000 });

    const { code } = await waitForOtpCode(email, { excludeIds: existingIds });
    const wrongCode = code === '000000' ? '111111' : '000000';

    // Wrong OTP code must fail
    await page.getByLabel('6 haneli giriş kodu').fill(wrongCode);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      /Kod geçersiz ya da süresi dolmuş/i,
    );
    expect(new URL(page.url()).pathname).toBe('/dogrula');

    // Correct OTP code succeeds
    await page.getByLabel('6 haneli giriş kodu').fill(code);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/dogrula'), { timeout: 15_000 });

    if (new URL(page.url()).pathname.startsWith('/profil/olustur')) {
      await page.getByLabel('Görünen ad').fill('Güvenlik Testi');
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
    await page.goto('/giris');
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
