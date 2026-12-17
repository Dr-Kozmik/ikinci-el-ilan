import { expect, test } from '@playwright/test';
import { signInSynthetic } from './helpers/session';

test.describe('Accessibility basics (roles and labels, no extra dependency)', () => {
  test('landing page has landmarks, one h1 and a skip link', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ana içeriğe geç' })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  });

  test('every header link has an accessible name', async ({ page }) => {
    await page.goto('/');
    const links = page.getByRole('banner').getByRole('link');
    const count = await links.count();
    expect(count).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < count; i += 1) {
      const link = links.nth(i);
      const name = (await link.getAttribute('aria-label')) ?? (await link.innerText());
      expect(name.trim().length).toBeGreaterThan(0);
    }
  });

  test('notifications page offers a Forum tab and settings has the deletion request', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'tr-TR' });
    try {
      await signInSynthetic(context);
      const page = await context.newPage();
      await page.goto('/bildirimler');
      await expect(page.getByRole('heading', { name: 'Bildirimler', level: 1 })).toBeVisible();
      const tabs = page.getByRole('tablist', { name: 'Bildirim türleri' });
      await expect(tabs.getByRole('tab', { name: /Forum/ })).toBeVisible();
      await tabs.getByRole('tab', { name: /Forum/ }).click();
      await expect(tabs.getByRole('tab', { name: /Forum/ })).toHaveAttribute('aria-selected', 'true');

      await page.goto('/ayarlar');
      const region = page.getByRole('region', { name: 'Hesabım ve verilerim' });
      await expect(region).toBeVisible();
      await region.getByRole('button', { name: 'Hesabımı silme talebi oluştur' }).click();
      await region.getByLabel('Nedeni (isteğe bağlı)').fill('Mezun oldum, hesabım silinsin.');
      const submitBtn = region.getByRole('button', { name: 'Silme talebini gönder' });
      await expect(submitBtn).toBeDisabled();
      await region.getByRole('checkbox').check();
      await expect(submitBtn).toBeEnabled();
      await submitBtn.click();
      await expect(region.getByRole('status')).toContainText('incelemede');
      await page.reload();
      await expect(page.getByRole('region', { name: 'Hesabım ve verilerim' }).getByRole('status')).toContainText('incelemede');
    } finally {
      await context.close();
    }
  });
});
