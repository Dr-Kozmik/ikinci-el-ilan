import { expect, type Page } from '@playwright/test';

export const FORUM_VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;

export async function assertNoHorizontalOverflow(page: Page, label: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `horizontal overflow on ${label} (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(innerWidth);
}

/** Creates a topic through the form and returns its id. */
export async function createTopicViaUi(page: Page, input: { title: string; body: string; category?: string }) {
  await page.goto(input.category ? `/forum/yeni?kategori=${input.category}` : '/forum/yeni');
  await expect(page.getByRole('heading', { name: 'Yeni konu aç' })).toBeVisible();
  await page.getByLabel('Başlık').fill(input.title);
  await page.getByLabel('Konu metni').fill(input.body);
  await page.getByRole('button', { name: 'Konuyu yayınla' }).click();
  await page.waitForURL(/\/forum\/konu\/[^/]+$/, { timeout: 15_000 });
  return new URL(page.url()).pathname.split('/').pop()!;
}
