import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { listMailpitMessageIdsFor, waitForOtpCode } from './helpers/mailpit';

test('verify once, use a password, recover it, upload profile and multiple listing photos', async ({ page }) => {
  test.setTimeout(180_000);
  const email = makeSyntheticEmail('password-flow');
  const password = 'E2e unique campus password 123!';
  const nextPassword = 'A different recovered password 456!';
  const started = Date.now();
  await loginWithOtp(page, { email, displayName: 'Deniz Kaya', nextPath: '/profil' });
  await expect(page.getByRole('heading', { name: 'Profilim', exact: true })).toBeVisible();
  await expect(page.getByText('D**** K****', { exact: true }).first()).toBeVisible();
  await page.getByLabel('Fotoğraf yükle / değiştir (isteğe bağlı)').setInputFiles('public/assets/demo/termodinamik-2.webp');
  await expect(page.getByText('Fotoğrafın moderatör onayını bekliyor.')).toBeVisible();
  await mkdir('artifacts/password-flow', { recursive: true });
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `artifacts/password-flow/profile-${width}.png`, fullPage: true });
  }
  await page.goto('/ilan/yeni');
  await page.getByLabel('Kitap fotoğrafı yükle').setInputFiles(['public/assets/demo/termodinamik-2.webp', 'public/assets/demo/mukavemet-1.webp']);
  await expect(page.getByRole('heading', { name: '1. Kitabının fotoğrafları (2/6)', exact: true })).toBeVisible();
  await expect(page.getByText('2 fotoğraf taslağa kaydedildi.', { exact: false })).toBeVisible();
  await page.screenshot({ path: 'artifacts/password-flow/listing-multiple-1440.png', fullPage: true });
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Çıkış yap', exact: true }).click();
  await page.goto('/giris');
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  const before = await listMailpitMessageIdsFor(email);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await page.waitForURL(url => !['/giris', '/profil/olustur'].includes(url.pathname));
  expect((await listMailpitMessageIdsFor(email)).size).toBe(before.size);
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Çıkış yap', exact: true }).click();
  // Respect the real per-address resend cooldown instead of weakening the limiter for tests.
  await page.waitForTimeout(Math.max(0, 61_000 - (Date.now() - started)));
  await page.goto('/sifremi-unuttum');
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByRole('button', { name: 'Kod gönder', exact: true }).click();
  await page.waitForURL(/purpose=reset/);
  const { code } = await waitForOtpCode(email, { excludeIds: before });
  await page.getByLabel('6 haneli doğrulama kodu').fill(code);
  await page.getByLabel('Yeni şifre', { exact: true }).fill(nextPassword);
  await page.getByLabel('Yeni şifre tekrar', { exact: true }).fill(nextPassword);
  await page.getByRole('button', { name: 'Şifremi yenile', exact: true }).click();
  await page.waitForURL(/\/giris\?reset=1/);
  await expect(page.getByRole('status').filter({ hasText: 'Şifren yenilendi.' })).toBeVisible();
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(nextPassword);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await page.waitForURL(url => !['/giris', '/profil/olustur'].includes(url.pathname));
});
