import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Signed-out visitors see the SAME navigation as members; member-only pages show an in-page login card
 * (ADR-012). No redirect, no 401 console errors, no horizontal overflow, noindex.
 */
const EVIDENCE = path.resolve(process.cwd(), 'artifacts/e2e-evidence');
const GATED = ['/mesajlar', '/bildirimler', '/ilan/yeni', '/profil', '/kaydedilenler', '/ayarlar', '/profil/ilanlarim', '/forum/yeni'];
const VIEWPORTS = [{ width: 360, height: 780 }, { width: 1440, height: 900 }];
const MOBILE_LABELS = ['Keşfet', 'Forum', 'İlan ver', 'Mesajlar', 'Profil'];
const HEADER_LABELS = ['Favoriler', 'Forum', 'Mesajlar', 'Bildirimler', 'Profil'];

/** Both bars are always in the DOM (CSS hides one per breakpoint), so they are compared regardless of viewport. */
async function navSnapshot(page: Page) {
  const header = await page.locator('nav[aria-label="Hesap ve ilanlar"] a').evaluateAll((els) =>
    els.map((el) => [el.getAttribute('href'), el.getAttribute('aria-label') ?? el.textContent?.trim()]));
  const mobile = await page.locator('nav[aria-label="Ana menü"] a').evaluateAll((els) =>
    els.map((el) => [el.getAttribute('href'), el.textContent?.trim()]));
  return { header, mobile };
}

test.describe('Guest gates', () => {
  test('every gated page: same nav as members, login card, correct next, no errors, no overflow', async ({ page }) => {
    await mkdir(EVIDENCE, { recursive: true });
    const problems: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('response', (response) => { if (response.status() === 401) problems.push(`401 ${response.url()}`); });

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const target of GATED) {
        await page.goto(target);
        expect(new URL(page.url()).pathname).toBe(target);
        const gate = page.getByTestId('login-required');
        await expect(gate.getByRole('heading', { level: 1 })).toContainText('giriş yap');
        await expect(gate).toContainText('Bu sayfa kampüs e-postanla giriş yapan üyelere açık.');
        await expect(gate.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', `/giris?next=${encodeURIComponent(target)}`);
        await expect(gate.getByRole('link', { name: "Keşfet'e dön" })).toHaveAttribute('href', '/kesfet');
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

        const nav = await navSnapshot(page);
        expect(nav.mobile.map(([, label]) => label)).toEqual(MOBILE_LABELS);
        expect(nav.mobile.map(([href]) => href)).toEqual(['/kesfet', '/forum', '/ilan/yeni', '/mesajlar', '/profil']);
        expect(nav.header.map(([, label]) => label)).toEqual([...HEADER_LABELS, 'İlan ver']);
        expect(nav.header.map(([href]) => href)).toEqual(['/kaydedilenler', '/forum', '/mesajlar', '/bildirimler', '/profil', '/ilan/yeni']);
        expect(JSON.stringify(nav)).not.toContain('/giris');
        await expect(page.getByRole('navigation', { name: viewport.width < 1024 ? 'Ana menü' : 'Hesap ve ilanlar' })).toBeVisible();

        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${target} @${viewport.width}`).toBeLessThanOrEqual(0);
        if (['/mesajlar', '/bildirimler', '/ilan/yeni', '/profil'].includes(target)) {
          await page.screenshot({ path: path.join(EVIDENCE, `guest-gate-${target.slice(1).replaceAll('/', '-')}-${viewport.width}.png`), fullPage: true });
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test('navigation is identical on a gated page and on a public page', async ({ page }) => {
    await page.goto('/mesajlar');
    const gated = await navSnapshot(page);
    await page.goto('/kesfet');
    expect(await navSnapshot(page)).toEqual(gated);
  });
});
