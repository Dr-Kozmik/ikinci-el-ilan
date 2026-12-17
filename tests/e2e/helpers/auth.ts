import { expect, type Page } from '@playwright/test';
import { listMailpitMessageIdsFor, waitForOtpCode } from './mailpit';

export const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';

let emailCounter = 0;

export function makeSyntheticEmail(prefix: string): string {
  emailCounter += 1;
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${emailCounter}`;
  return `qa-${prefix}-${stamp}@${CAMPUS_DOMAIN}`;
}

export type LoginWithOtpOptions = {
  email: string;
  displayName: string;
  departmentName?: string;
  nextPath?: string;
};

export type LoginWithOtpResult = {
  email: string;
  displayName: string;
  otp: string;
};

export async function loginWithOtp(
  page: Page,
  options: LoginWithOtpOptions,
): Promise<LoginWithOtpResult> {
  const { email, displayName, departmentName, nextPath } = options;
  const loginUrl = nextPath ? `/kayit?next=${encodeURIComponent(nextPath)}` : '/kayit';

  await page.goto(loginUrl);
  await expect(page.getByRole('heading', { name: 'Kampüs360’a üye ol' })).toBeVisible();

  const existingIds = await listMailpitMessageIdsFor(email);
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByRole('button', { name: 'Kod gönder' }).click();

  await page.waitForURL(/\/dogrula/, { timeout: 15_000 });
  const { code } = await waitForOtpCode(email, { excludeIds: existingIds });

  await page.getByLabel('6 haneli doğrulama kodu').fill(code);
  await page.getByRole('button', { name: 'E-postamı doğrula' }).click();

  await page.waitForURL((url) => !url.pathname.startsWith('/dogrula'), { timeout: 15_000 });

  if (new URL(page.url()).pathname.startsWith('/profil/olustur')) {
    await expect(
      page.getByRole('heading', { name: 'Kampüs profilini oluştur' }),
    ).toBeVisible();
    await page.getByLabel('Adın ve soyadın').fill(displayName);
    await page.getByLabel('Şifre', { exact: true }).fill('E2e unique campus password 123!');
    await page.getByLabel('Şifre tekrar', { exact: true }).fill('E2e unique campus password 123!');
    if (departmentName) {
      const deptSelect = page.locator('select[name="departmentId"]');
      const option = deptSelect.locator('option', { hasText: departmentName });
      if ((await option.count()) > 0) {
        const value = await option.first().getAttribute('value');
        if (value) await deptSelect.selectOption(value);
      }
    }
    await page.getByRole('button', { name: 'Profilimi oluştur ve devam et' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/profil/olustur'), {
      timeout: 15_000,
    });
  }

  return { email, displayName, otp: code };
}
