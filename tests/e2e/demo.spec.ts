import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { E2E_BASE_URL } from './helpers/env';
import { createSyntheticBookPng, isMinioAvailable } from './helpers/fixtures';

const ORIGIN = E2E_BASE_URL;

test.describe('Definition of Done end-to-end marketplace flow', () => {
  test('A publishes Termodinamik II, B negotiates live, A reserves & sells, C is denied private resources', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);

    const isMobile = Boolean(testInfo.project.use.isMobile);
    const contextOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: testInfo.project.use.viewport ?? { width: 1440, height: 900 },
      isMobile,
      hasTouch: Boolean(testInfo.project.use.hasTouch),
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const minioReady = await isMinioAvailable();
    if (!minioReady) {
      testInfo.annotations.push({
        type: 'minio-unavailable',
        description:
          'MinIO S3 storage was unavailable; listing image upload and private image 404 verification were skipped.',
      });
    }

    const contextA = await browser.newContext(contextOptions);
    const contextB = await browser.newContext(contextOptions);
    const contextC = await browser.newContext(contextOptions);

    try {
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();
      const pageC = await contextC.newPage();

      const suffix = testInfo.project.name;
      const emailA = makeSyntheticEmail(`demo-a-${suffix}`);
      const emailB = makeSyntheticEmail(`demo-b-${suffix}`);
      const emailC = makeSyntheticEmail(`demo-c-${suffix}`);

      const sellerName = `Ayşe Demir ${suffix}`;
      const buyerName = `Berk Yılmaz ${suffix}`;
      const outsiderName = `Can Kaya ${suffix}`;

      // 1. Log in A, B, C via real Email OTP (Mailpit)
      await loginWithOtp(pageA, {
        email: emailA,
        displayName: sellerName,
        departmentName: 'Makine Mühendisliği',
      });
      await loginWithOtp(pageB, {
        email: emailB,
        displayName: buyerName,
        departmentName: 'Makine Mühendisliği',
      });
      await loginWithOtp(pageC, {
        email: emailC,
        displayName: outsiderName,
        departmentName: 'Makine Mühendisliği',
      });

      // 2. A creates listing "Termodinamik II" for 500 TL and publishes it
      await pageA.goto('/ilan/yeni');
      await expect(pageA.getByLabel('İlan başlığı')).toBeVisible();

      let uploadedImageUrl: string | null = null;
      if (minioReady) {
        const pngBuffer = await createSyntheticBookPng();
        await pageA.locator('input[aria-label="Kitap fotoğrafı yükle"]').setInputFiles({
          name: 'termodinamik-2.png',
          mimeType: 'image/png',
          buffer: pngBuffer,
        });
        await expect(pageA.getByText('Fotoğraflar taslağa kaydedildi.')).toBeVisible();
        const uploadedImg = pageA.locator('img[alt="Kitap fotoğrafı"]').first();
        await expect(uploadedImg).toBeVisible();
        uploadedImageUrl = await uploadedImg.getAttribute('src');
        expect(uploadedImageUrl).toMatch(/^\/api\/images\//);
      }

      await pageA.getByLabel('İlan başlığı').fill('Termodinamik II');
      const courseSelect = pageA.locator('select[name="courseId"]');
      const termoOption = courseSelect.locator('option', { hasText: 'Termodinamik II' });
      if ((await termoOption.count()) > 0) {
        const courseId = await termoOption.first().getAttribute('value');
        if (courseId) await courseSelect.selectOption(courseId);
      }
      await pageA.locator('select[name="condition"]').selectOption('GOOD');
      await pageA.locator('select[name="priceMode"]').selectOption('NEGOTIABLE');
      await pageA.getByLabel('Fiyat (TL)').fill('500');
      await pageA
        .locator('textarea[name="description"]')
        .fill(
          `Termodinamik II ders kitabı, temiz ve notsuz. E2E test senaryosu (${suffix}).`,
        );

      await pageA.getByRole('button', { name: 'Önizle ve yayınla' }).click();
      await pageA.waitForURL(/\/ilan\/[^/]+$/, { timeout: 15_000 });
      const listingId = new URL(pageA.url()).pathname.split('/').pop()!;
      expect(listingId).toBeTruthy();

      await expect(pageA.getByRole('heading', { name: 'Termodinamik II' })).toBeVisible();
      await expect(pageA.getByText('Yayında')).toBeVisible();

      // 3. B searches "termo 2" on /kesfet, finds it, opens it, starts conversation
      await pageB.goto('/kesfet');
      await expect(pageB.getByRole('heading', { name: 'Kampüste yeni bir sayfa.' })).toBeVisible();

      if (isMobile) {
        const filterToggle = pageB.getByRole('button', { name: 'Filtrele' });
        await filterToggle.click();
      }
      await pageB.getByLabel('Kitap veya ders', { exact: true }).fill('termo 2');
      await pageB.getByRole('button', { name: 'Uygula' }).click();

      await pageB.waitForURL(/\/kesfet\?.*q=termo/i, { timeout: 15_000 });
      const listingLink = pageB.locator(`a[href="/ilan/${listingId}"]`).first();
      await expect(listingLink).toBeVisible();
      await expect(listingLink).toContainText('Termodinamik II');

      await listingLink.click();
      await pageB.waitForURL(new RegExp(`/ilan/${listingId}$`), { timeout: 15_000 });
      await expect(pageB.getByRole('heading', { name: 'Termodinamik II' })).toBeVisible();

      await pageB.getByRole('button', { name: 'Mesaj gönder / teklif ver' }).click();
      await pageB.waitForURL(/\/mesajlar\/[^/]+$/, { timeout: 15_000 });
      const conversationId = new URL(pageB.url()).pathname.split('/').pop()!;
      expect(conversationId).toBeTruthy();
      await expect(pageB.getByText('Canlı bağlantıda')).toBeVisible();

      // A opens the conversation via /mesajlar BEFORE B submits the offer so A sees it live (no reload)
      await pageA.goto('/mesajlar');
      const convLinkForA = pageA.locator(`a[href="/mesajlar/${conversationId}"]`).first();
      await expect(convLinkForA).toBeVisible();
      await convLinkForA.click();
      await pageA.waitForURL(new RegExp(`/mesajlar/${conversationId}$`), { timeout: 15_000 });
      await expect(pageA.getByText('Canlı bağlantıda')).toBeVisible();

      // 4. B offers 400 TL
      await pageB.getByRole('button', { name: 'Teklif ver' }).click();
      await pageB.getByLabel('Teklif tutarı (TL)').fill('400');
      await pageB.getByRole('button', { name: 'Teklifi gönder' }).click();
      await expect(pageB.locator('article[aria-label="Teklif kartı"]').filter({ hasText: '400' })).toBeVisible();

      // 5. A sees the 400 TL offer LIVE (without reloading!)
      const offerCard400OnA = pageA
        .locator('article[aria-label="Teklif kartı"]')
        .filter({ hasText: '400' });
      await expect(offerCard400OnA).toBeVisible({ timeout: 15_000 });
      await expect(offerCard400OnA.getByRole('button', { name: 'Karşı teklif' })).toBeVisible();

      // Move B to /bildirimler so B receives A's counteroffer notification there
      await pageB.goto('/bildirimler');
      await expect(pageB.getByRole('heading', { name: 'Bildirimler' })).toBeVisible();

      // A counters 450 TL
      await offerCard400OnA.getByRole('button', { name: 'Karşı teklif' }).click();
      await pageA.getByLabel('Karşı teklifin (TL)').fill('450');
      await pageA.getByRole('button', { name: 'Karşı teklifi gönder' }).click();
      await expect(
        pageA.locator('article[aria-label="Teklif kartı"]').filter({ hasText: '450' }),
      ).toBeVisible();

      // 6. B receives notification in /bildirimler, clicks it, lands in conversation, accepts 450 TL
      const counterNotif = pageB
        .getByRole('button')
        .filter({ hasText: /karşı teklif/i })
        .filter({ hasText: '450' })
        .first();
      await expect(counterNotif).toBeVisible({ timeout: 15_000 });
      await counterNotif.click();

      await pageB.waitForURL(new RegExp(`/mesajlar/${conversationId}$`), { timeout: 15_000 });
      await expect(pageB.getByText('Canlı bağlantıda')).toBeVisible();

      const offerCard450OnB = pageB
        .locator('article[aria-label="Teklif kartı"]')
        .filter({ hasText: '450' });
      await expect(offerCard450OnB).toBeVisible();
      await offerCard450OnB.getByRole('button', { name: 'Kabul et' }).click();

      await expect(offerCard450OnB.getByText('Anlaşma sağlandı.')).toBeVisible();
      // A also sees acceptance live without reload
      await expect(
        pageA
          .locator('article[aria-label="Teklif kartı"]')
          .filter({ hasText: '450' })
          .getByText('Anlaşma sağlandı.'),
      ).toBeVisible({ timeout: 15_000 });

      // 7. A and B exchange chat messages live without reloading
      const chatRegionA = pageA.getByRole('region', { name: 'Canlı sohbet' });
      const chatRegionB = pageB.getByRole('region', { name: 'Canlı sohbet' });

      const msgFromA = `Kütüphane önünde 14:00 uygun mu? (${suffix})`;
      await pageA.locator('#campus-chat-input').fill(msgFromA);
      await pageA.getByRole('button', { name: 'Mesajı gönder' }).click();
      await expect(chatRegionA.getByText(msgFromA)).toBeVisible();
      await expect(chatRegionB.getByText(msgFromA)).toBeVisible({ timeout: 15_000 });

      const msgFromB = `Uygun, kütüphane girişinde görüşürüz! (${suffix})`;
      await pageB.locator('#campus-chat-input').fill(msgFromB);
      await pageB.getByRole('button', { name: 'Mesajı gönder' }).click();
      await expect(chatRegionB.getByText(msgFromB)).toBeVisible();
      await expect(chatRegionA.getByText(msgFromB)).toBeVisible({ timeout: 15_000 });

      // Capture conversation offers and A's notifications for C's authorization checks
      const convDetailRes = await pageA.request.get(`/api/conversations/${conversationId}`);
      expect(convDetailRes.status()).toBe(200);
      const convDetail = (await convDetailRes.json()) as {
        offers: { id: string }[];
      };
      const firstOfferId = convDetail.offers[0]?.id;
      expect(firstOfferId).toBeTruthy();

      const notifResA = await pageA.request.get('/api/notifications');
      expect(notifResA.status()).toBe(200);
      const notifBodyA = (await notifResA.json()) as { items: { id: string }[] };
      const aNotificationId = notifBodyA.items[0]?.id;
      expect(aNotificationId).toBeTruthy();

      // 8. A reserves the listing, then marks it sold
      await pageA.goto(`/ilan/${listingId}`);
      await expect(pageA.getByRole('button', { name: 'Rezerve et' })).toBeVisible();
      await pageA.getByRole('button', { name: 'Rezerve et' }).click();
      await expect(pageA.getByText('Ayrıldı', { exact: true })).toBeVisible();

      await pageA.getByRole('button', { name: 'Satıldı olarak işaretle' }).click();
      await expect(pageA.getByText('Satıldı', { exact: true })).toBeVisible();

      // Verify A and B can still read the sold listing image if MinIO is available
      if (uploadedImageUrl) {
        const imgResA = await pageA.request.get(uploadedImageUrl);
        expect(imgResA.status()).toBe(200);
        const imgResB = await pageB.request.get(uploadedImageUrl);
        expect(imgResB.status()).toBe(200);
      }

      // 9. C (third account) gets 404 / unauthorized across all private resources
      // 9a. A-B conversation page
      await pageC.goto(`/mesajlar/${conversationId}`);
      await expect(pageC.locator('#campus-chat-input')).toHaveCount(0);
      await expect(pageC.getByRole('main').getByRole('alert')).toBeVisible();
      await expect(pageC.getByText(msgFromA)).toHaveCount(0);

      // 9b. Conversation & messages API
      const cConvGet = await pageC.request.get(`/api/conversations/${conversationId}`);
      expect([403, 404]).toContain(cConvGet.status());

      const cMsgGet = await pageC.request.get(`/api/conversations/${conversationId}/messages`);
      expect([403, 404]).toContain(cMsgGet.status());

      const cMsgPost = await pageC.request.post(`/api/conversations/${conversationId}/messages`, {
        headers: { Origin: ORIGIN },
        data: { body: 'Yetkisiz mesaj', clientMessageId: crypto.randomUUID() },
      });
      expect([403, 404]).toContain(cMsgPost.status());

      // 9c. Offers API
      const cOfferCreate = await pageC.request.post(`/api/conversations/${conversationId}/offers`, {
        headers: { Origin: ORIGIN },
        data: { amountKurus: 30000, clientOfferId: crypto.randomUUID() },
      });
      expect([403, 404]).toContain(cOfferCreate.status());

      const cOfferAccept = await pageC.request.post(`/api/offers/${firstOfferId}/accept`, {
        headers: { Origin: ORIGIN },
      });
      expect([403, 404]).toContain(cOfferAccept.status());

      // 9d. A's notifications
      const cNotifList = await pageC.request.get('/api/notifications');
      expect(cNotifList.status()).toBe(200);
      const cNotifBody = (await cNotifList.json()) as { items: { id: string }[] };
      expect(cNotifBody.items.some((item) => item.id === aNotificationId)).toBe(false);

      const cNotifRead = await pageC.request.post(`/api/notifications/${aNotificationId}/read`, {
        headers: { Origin: ORIGIN },
      });
      expect([403, 404]).toContain(cNotifRead.status());

      // 9e. Edit page & PATCH API of A's listing
      await pageC.goto(`/ilan/${listingId}/duzenle`);
      await expect(pageC.getByRole('main').getByRole('alert')).toBeVisible();
      await expect(pageC.getByLabel('İlan başlığı')).toHaveCount(0);

      const cListingPatch = await pageC.request.patch(`/api/listings/${listingId}`, {
        headers: { Origin: ORIGIN },
        data: { title: 'Yetkisiz düzenleme' },
      });
      expect([403, 404]).toContain(cListingPatch.status());

      // 9f. Private images of the sold listing
      if (uploadedImageUrl) {
        const cImageGet = await pageC.request.get(uploadedImageUrl);
        expect([403, 404]).toContain(cImageGet.status());
      }
    } finally {
      await contextA.close();
      await contextB.close();
      await contextC.close();
    }
  });
});
