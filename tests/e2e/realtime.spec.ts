import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { E2E_BASE_URL } from './helpers/env';
import { approveTargetViaAdminApi, signInStaff } from './helpers/moderation';

const ORIGIN = E2E_BASE_URL;

async function createPublishedListingViaApi(
  req: APIRequestContext,
  adminContext: BrowserContext,
  title: string,
): Promise<string> {
  const created = await req.post('/api/listings', {
    headers: { Origin: ORIGIN },
    data: {
      title,
      description: 'Realtime ve eşzamanlılık testi için sentetik ders kitabı ilanı.',
      condition: 'GOOD',
      priceMode: 'FREE',
    },
  });
  expect(created.status()).toBe(200);
  const draft = (await created.json()) as { id: string };

  const published = await req.post(`/api/listings/${draft.id}/publish`, {
    headers: { Origin: ORIGIN },
    data: {},
  });
  expect(published.status()).toBe(200);
  await approveTargetViaAdminApi(adminContext, { target: 'LISTING', targetId: draft.id });
  return draft.id;
}

async function createConversationViaApi(
  req: APIRequestContext,
  listingId: string,
): Promise<string> {
  const res = await req.post('/api/conversations', {
    headers: { Origin: ORIGIN },
    data: { listingId },
  });
  expect(res.status()).toBe(200);
  const conv = (await res.json()) as { id: string };
  return conv.id;
}

test.describe('Realtime resilience and concurrency invariants', () => {
  test('offline/online reconnect delivers retried and live messages exactly once; concurrent accept yields one 200 and one 409 conflict', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);

    const contextOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const contextA = await browser.newContext(contextOptions);
    const contextB = await browser.newContext(contextOptions);
    const contextAdmin = await browser.newContext(contextOptions);

    try {
      await signInStaff(contextAdmin, { displayName: 'Realtime Yönetici' });
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();

      await loginWithOtp(pageA, {
        email: makeSyntheticEmail('rt-seller'),
        displayName: 'Ece Satıcı',
      });
      await loginWithOtp(pageB, {
        email: makeSyntheticEmail('rt-buyer'),
        displayName: 'Mert Alıcı',
      });

      // --- Part 1: Offline / Online + message sent while reconnecting delivered exactly once ---
      const listingId1 = await createPublishedListingViaApi(
        pageA.request,
        contextAdmin,
        'Akışkanlar Mekaniği',
      );
      const convId1 = await createConversationViaApi(pageB.request, listingId1);

      await pageA.goto(`/mesajlar/${convId1}`);
      await pageB.goto(`/mesajlar/${convId1}`);
      await expect(pageA.getByText('Canlı bağlantıda')).toBeVisible();
      await expect(pageB.getByText('Canlı bağlantıda')).toBeVisible();

      // Take B offline
      await contextB.setOffline(true);
      await expect(pageB.getByText('Çevrimdışı', { exact: true })).toBeVisible({ timeout: 10_000 });

      // Send a message while offline -> fails locally with Retry button
      const offlineMsg = `Çevrimdışı mesaj tekil kontrol ${Date.now()}`;
      await pageB.locator('#campus-chat-input').fill(offlineMsg);
      await pageB.getByRole('button', { name: 'Mesajı gönder' }).click();
      await expect(pageB.getByText('Gönderilemedi')).toBeVisible({ timeout: 10_000 });
      const retryButton = pageB.getByRole('button', { name: 'Tekrar dene' });
      await expect(retryButton).toBeVisible();

      // Bring B back online and immediately retry the failed message + send a reconnect message
      await contextB.setOffline(false);
      await retryButton.click();

      const reconnectMsg = `Yeniden bağlanırken gönderilen mesaj ${Date.now()}`;
      await pageB.locator('#campus-chat-input').fill(reconnectMsg);
      await pageB.getByRole('button', { name: 'Mesajı gönder' }).click();

      // Wait for live connection recovery and both messages on both sides (scoped to live chat region)
      const chatRegionA = pageA.getByRole('region', { name: 'Canlı sohbet' });
      const chatRegionB = pageB.getByRole('region', { name: 'Canlı sohbet' });
      await expect(pageB.getByText('Canlı bağlantıda')).toBeVisible({ timeout: 15_000 });
      await expect(chatRegionA.getByText(offlineMsg)).toBeVisible({ timeout: 15_000 });
      await expect(chatRegionA.getByText(reconnectMsg)).toBeVisible({ timeout: 15_000 });

      // Assert each message appears EXACTLY ONCE in the chat timeline on both A and B
      await expect(chatRegionA.locator('p', { hasText: offlineMsg })).toHaveCount(1);
      await expect(chatRegionB.locator('p', { hasText: offlineMsg })).toHaveCount(1);
      await expect(chatRegionA.locator('p', { hasText: reconnectMsg })).toHaveCount(1);
      await expect(chatRegionB.locator('p', { hasText: reconnectMsg })).toHaveCount(1);

      // Verify canonical database state also stores each message exactly once
      const messagesRes = await pageA.request.get(`/api/conversations/${convId1}/messages`);
      expect(messagesRes.status()).toBe(200);
      const messagesJson = (await messagesRes.json()) as { items: { body: string }[] };
      expect(messagesJson.items.filter((m) => m.body === offlineMsg)).toHaveLength(1);
      expect(messagesJson.items.filter((m) => m.body === reconnectMsg)).toHaveLength(1);

      // --- Part 2: Concurrent accept from two pages -> one 200 success, one 409 conflict message ---
      const listingId2 = await createPublishedListingViaApi(
        pageA.request,
        contextAdmin,
        'Mukavemet I',
      );
      const convId2 = await createConversationViaApi(pageB.request, listingId2);

      // Buyer B creates a pending offer via API
      const offerCreate = await pageB.request.post(`/api/conversations/${convId2}/offers`, {
        headers: { Origin: ORIGIN },
        data: { clientOfferId: crypto.randomUUID() },
      });
      expect(offerCreate.status()).toBe(200);

      // Open two independent pages for Seller A on the same conversation
      const pageA2 = await contextA.newPage();
      await pageA.goto(`/mesajlar/${convId2}`);
      await pageA2.goto(`/mesajlar/${convId2}`);

      const acceptBtn1 = pageA
        .locator('article[aria-label="Talep kartı"]')
        .getByRole('button', { name: 'Bu kişiye ver' });
      const acceptBtn2 = pageA2
        .locator('article[aria-label="Talep kartı"]')
        .getByRole('button', { name: 'Bu kişiye ver' });

      await expect(acceptBtn1).toBeVisible();
      await expect(acceptBtn2).toBeVisible();

      const [res1, res2] = await Promise.all([
        pageA.waitForResponse(
          (res) => res.url().includes('/api/offers/') && res.url().endsWith('/accept'),
        ),
        pageA2.waitForResponse(
          (res) => res.url().includes('/api/offers/') && res.url().endsWith('/accept'),
        ),
        acceptBtn1.click(),
        acceptBtn2.click(),
      ]);

      const statuses = [res1.status(), res2.status()].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const conflictPage = res1.status() === 409 ? pageA : pageA2;
      const successPage = res1.status() === 200 ? pageA : pageA2;

      await expect(conflictPage.getByRole('main').getByRole('alert')).toContainText(
        /zaten kabul edilmiş|zaten kabul edildi/i,
      );
      await expect(successPage.getByText('Anlaşma sağlandı.')).toBeVisible();
      await pageA2.close();
    } finally {
      await contextA.close();
      await contextB.close();
      await contextAdmin.close();
    }
  });
});
