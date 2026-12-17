import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_BASE_URL } from './helpers/env';
import { createSyntheticBookPng, isMinioAvailable } from './helpers/fixtures';
import { assertNoHorizontalOverflow, createTopicViaUi } from './helpers/forum';
import { approveSubmissionViaUi, signInStaff, waitForSubmissionDetailUrl } from './helpers/moderation';
import { signInSynthetic } from './helpers/session';

const ORIGIN = E2E_BASE_URL;
const ARTIFACT_DIR = path.resolve(process.cwd(), 'artifacts/moderation-e2e');

async function assertNoOverflowAt(page: Page, width: number, height: number, route: string) {
  await page.setViewportSize({ width, height });
  await page.goto(route);
  await page.waitForLoadState('networkidle').catch(() => {});
  await assertNoHorizontalOverflow(page, `${route} @${width}px`);
}

test.describe('Mandatory content moderation E2E (roles, listings, edits, removal, forum, responsive)', () => {
  test('listing approval lifecycle: submit, isolation, reject validation & reason, resubmit, approve, live-preserving edit, unauthorized 403, admin removal', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);

    const run = Date.now().toString(36);
    const minioReady = await isMinioAvailable();
    if (!minioReady) {
      testInfo.annotations.push({
        type: 'minio-unavailable',
        description: 'MinIO was unavailable; image URL 404/200 verification was skipped.',
      });
    }

    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const guestCtx = await browser.newContext(baseOptions);
    const ctxA = await browser.newContext(baseOptions);
    const ctxB = await browser.newContext(baseOptions);
    const ctxAdmin = await browser.newContext(baseOptions);

    try {
      await signInSynthetic(ctxA, { displayName: `Mod Satıcı ${run}`, role: 'USER' });
      await signInSynthetic(ctxB, { displayName: `Mod Alıcı ${run}`, role: 'USER' });
      await signInStaff(ctxAdmin, { displayName: `Mod Yönetici ${run}`, role: 'ADMIN' });

      const guestPage = await guestCtx.newPage();
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const adminPage = await ctxAdmin.newPage();

      // --- 1. A creates & submits a physical listing ---
      const initialTitle = `Kuantum Mekaniği ${run}`;
      const editedTitle = `Kuantum Mekaniği 3. Baskı ${run}`;
      const rejectReason = `Baskı yılı ve kitap kondisyon ayrıntısı açıklama kısmında eksik (${run}).`;
      const removalReason = `Kampüs ilan politikalarına aykırı içerik tespit edildi (${run}).`;

      await pageA.goto('/ilan/yeni');
      await expect(pageA.getByLabel('İlan başlığı')).toBeVisible();

      let uploadedImageUrl: string | null = null;
      if (minioReady) {
        const pngBuffer = await createSyntheticBookPng();
        await pageA.locator('input[aria-label="Kitap fotoğrafı yükle"]').setInputFiles({
          name: 'kuantum-mekanigi.png',
          mimeType: 'image/png',
          buffer: pngBuffer,
        });
        await expect(pageA.getByText('1 fotoğraf kaydedildi.', { exact: false })).toBeVisible();
        const img = pageA.locator('img[alt="Kitap fotoğrafı"]').first();
        await expect(img).toBeVisible();
        uploadedImageUrl = await img.getAttribute('src');
        expect(uploadedImageUrl).toMatch(/^\/api\/images\//);
      }

      await pageA.getByLabel('İlan başlığı').fill(initialTitle);
      await pageA.locator('select[name="condition"]').selectOption('GOOD');
      await pageA.getByLabel('Karşılıksız').check();
      await pageA
        .locator('textarea[name="description"]')
        .fill(`Kuantum mekaniği ders kitabı, ilk gönderim açıklaması (${run}).`);

      await pageA.getByRole('button', { name: 'Onaya gönder' }).click();
      await expect(
        pageA.getByText('İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.'),
      ).toBeVisible({ timeout: 15_000 });

      // Extract listingId from confirmation's "İlanı görüntüle" link
      const viewListingLink = pageA.getByRole('link', { name: 'İlanı görüntüle' }).first();
      const listingHref = await viewListingLink.getAttribute('href');
      expect(listingHref).toMatch(/^\/ilan\/[^/]+$/);
      const listingId = listingHref!.split('/').pop()!;

      // A sees the listing under İlanlarım -> "Onay bekleyenler"
      await pageA.getByRole('link', { name: 'İlanlarım' }).first().click();
      await pageA.waitForURL(/\/profil\/ilanlarim/);
      await pageA.getByRole('navigation', { name: 'İlan durum sekmeleri' }).getByRole('link', { name: /Onay bekleyenler/ }).click();
      await pageA.waitForURL(/tab=pending/);
      await expect(pageA.getByRole('heading', { name: initialTitle })).toBeVisible();
      await expect(pageA.getByText('İnceleniyor').first()).toBeVisible();

      // --- 2. B and Guest cannot see the pending listing anywhere (Keşfet, search, direct URL, image URL) ---
      for (const [label, p] of [
        ['guest', guestPage],
        ['userB', pageB],
      ] as const) {
        await p.goto('/kesfet');
        await expect(
          p.locator(`a[href="/ilan/${listingId}"]`),
          `${label} should not see pending listing on /kesfet`,
        ).toHaveCount(0);

        await p.goto(`/kesfet?q=${encodeURIComponent(initialTitle)}`);
        await expect(
          p.locator(`a[href="/ilan/${listingId}"]`),
          `${label} should not find pending listing in search`,
        ).toHaveCount(0);

        await p.goto(`/ilan/${listingId}`);
        await expect(
          p.getByRole('main').getByRole('alert'),
          `${label} should see not-found on /ilan/${listingId}`,
        ).toContainText(/bulunamadı/i);

        expect((await p.request.get(`/api/listings/${listingId}`)).status(), `${label} API 404`).toBe(404);

        if (uploadedImageUrl) {
          expect((await p.request.get(uploadedImageUrl)).status(), `${label} image 404`).toBe(404);
        }
      }
      if (uploadedImageUrl) {
        expect((await pageA.request.get(uploadedImageUrl)).status(), 'owner image 200').toBe(200);
        expect((await adminPage.request.get(uploadedImageUrl)).status(), 'admin image 200').toBe(200);
      }

      // --- 3. Admin sees pending counter & queue, tests reject without reason, then rejects with reason ---
      await adminPage.goto('/yonetim');
      await expect(adminPage.getByRole('heading', { name: 'Yönetim özeti' })).toBeVisible();
      const pendingStat = adminPage.locator('li.adm-stat', { hasText: 'Onay bekleyen ilan' });
      await expect(pendingStat).toBeVisible();
      const pendingCountText = (await pendingStat.locator('.adm-stat__value').innerText()).replace(/\D/g, '');
      expect(Number(pendingCountText)).toBeGreaterThanOrEqual(1);

      const navListingApprovals = adminPage
        .getByRole('navigation', { name: 'Yönetim menüsü' })
        .getByRole('link', { name: /İlan onayları/ });
      await expect(navListingApprovals.locator('.adm-nav__badge')).toBeVisible();
      await navListingApprovals.click();
      await adminPage.waitForURL(/\/yonetim\/onay\/ilanlar/);

      await adminPage.goto(`/yonetim/onay/ilanlar?q=${encodeURIComponent(initialTitle)}`);
      const queueCard = adminPage.locator('li.adm-queue-card', { hasText: initialTitle }).first();
      await expect(queueCard).toBeVisible();
      await queueCard.getByRole('link', { name: 'İncele' }).click();
      const firstSubmissionId = await waitForSubmissionDetailUrl(adminPage);

      const decisionPanel = adminPage.getByRole('region', { name: 'Onay ve ret kararı' });

      // Reject without reason is blocked
      await decisionPanel.getByRole('button', { name: 'Reddet', exact: true }).click();
      await expect(decisionPanel.getByRole('alert')).toContainText('Ret gerekçesi en az 10 karakter olmalı.');

      // Reject with short reason is also blocked
      await decisionPanel.getByLabel('Kullanıcıya gösterilecek ret gerekçesi').fill('kısa');
      await decisionPanel.getByRole('button', { name: 'Reddet', exact: true }).click();
      await expect(decisionPanel.getByRole('alert')).toContainText('Ret gerekçesi en az 10 karakter olmalı.');

      // Reject with valid reason succeeds
      await decisionPanel.getByLabel('Kullanıcıya gösterilecek ret gerekçesi').fill(rejectReason);
      await decisionPanel.getByRole('button', { name: 'Reddet', exact: true }).click();
      await expect(adminPage.getByRole('heading', { name: 'Karar kaydedildi' })).toBeVisible();
      await expect(adminPage.getByRole('main').getByRole('status')).toContainText('Gönderim reddedildi');

      // --- 4. A sees rejection reason in Notifications and İlanlarım -> edits & resubmits ---
      await pageA.goto('/bildirimler');
      await expect(pageA.getByText(rejectReason).first()).toBeVisible({ timeout: 15_000 });

      await pageA.goto('/profil/ilanlarim?tab=rejected');
      await expect(pageA.getByRole('heading', { name: initialTitle })).toBeVisible();
      await expect(pageA.getByText(rejectReason)).toBeVisible();
      await pageA.getByRole('link', { name: 'Düzenle ve tekrar gönder' }).first().click();
      await pageA.waitForURL(new RegExp(`/ilan/${listingId}/duzenle$`));
      await expect(pageA.getByRole('main').getByRole('alert')).toContainText(rejectReason);

      await pageA
        .locator('textarea[name="description"]')
        .fill(`Kuantum mekaniği ders kitabı, 2024 baskı, çok temiz ve notsuz (${run}).`);
      await pageA.getByRole('button', { name: 'Onaya gönder' }).click();
      await expect(
        pageA.getByText('İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.'),
      ).toBeVisible({ timeout: 15_000 });

      // --- 5. Admin approves resubmitted listing -> B & Guest see it, A gets approved notification ---
      const { submissionId: approvedSubId } = await approveSubmissionViaUi(adminPage, {
        target: 'LISTING',
        title: initialTitle,
      });

      for (const [label, p] of [
        ['guest', guestPage],
        ['userB', pageB],
      ] as const) {
        await p.goto(`/kesfet?q=${encodeURIComponent(initialTitle)}`);
        await expect(p.getByRole('link', { name: initialTitle }).first(), `${label} sees approved listing in search`).toBeVisible();

        await p.goto(`/ilan/${listingId}`);
        await expect(p.getByRole('heading', { level: 1, name: initialTitle }), `${label} sees approved detail`).toBeVisible();

        if (uploadedImageUrl) {
          expect((await p.request.get(uploadedImageUrl)).status(), `${label} approved image 200`).toBe(200);
        }
      }

      await pageA.goto('/bildirimler');
      await expect(pageA.getByText(/onaylandı/i).first()).toBeVisible({ timeout: 15_000 });

      // --- 6. A edits approved listing title -> B still sees old title, A sees pending edit, Admin sees diff & approves -> B sees new title ---
      await pageA.goto(`/ilan/${listingId}/duzenle`);
      await expect(
        pageA.getByText(
          'Değişikliklerin yönetici onayından sonra yayına yansır; o zamana kadar ilanın mevcut haliyle yayında kalır.',
        ),
      ).toBeVisible();
      await pageA.getByLabel('İlan başlığı').fill(editedTitle);
      await pageA.getByRole('button', { name: 'Düzenlemeyi onaya gönder' }).click();
      await expect(pageA.getByText('Düzenlemen yönetici onayı bekliyor.')).toBeVisible({ timeout: 15_000 });

      // B still sees the OLD title while edit is pending
      await pageB.goto(`/ilan/${listingId}`);
      await expect(pageB.getByRole('heading', { level: 1, name: initialTitle })).toBeVisible();
      await expect(pageB.getByText(editedTitle)).toHaveCount(0);

      // A sees "Düzenleme onay bekliyor" in İlanlarım
      await pageA.goto('/profil/ilanlarim?tab=live');
      await expect(pageA.getByText('Düzenleme onay bekliyor').first()).toBeVisible();

      // Admin sees EDIT submission diff (old title vs new title) and approves
      await adminPage.goto(`/yonetim/onay/ilanlar?q=${encodeURIComponent(initialTitle)}`);
      const editCard = adminPage.locator('li.adm-queue-card', { hasText: editedTitle }).first();
      await expect(editCard).toBeVisible();
      await expect(editCard.getByText('Düzenleme')).toBeVisible();
      await editCard.getByRole('link', { name: 'İncele' }).click();
      const editSubmissionId = await waitForSubmissionDetailUrl(adminPage);

      const diffSection = adminPage.getByRole('region', { name: 'Değişiklik karşılaştırması' });
      await expect(diffSection).toBeVisible();
      await expect(diffSection.locator('.adm-diff-col--before')).toContainText(initialTitle);
      await expect(diffSection.locator('.adm-diff-col--after')).toContainText(editedTitle);

      await adminPage.getByRole('button', { name: 'Onayla', exact: true }).click();
      await expect(adminPage.getByRole('heading', { name: 'Karar kaydedildi' })).toBeVisible();
      await expect(adminPage.getByRole('main').getByRole('status')).toContainText(
        'Düzenleme onaylandı ve canlı ilana uygulandı.',
      );

      // B now sees the NEW title
      await pageB.goto(`/ilan/${listingId}`);
      await expect(pageB.getByRole('heading', { level: 1, name: editedTitle })).toBeVisible();

      // --- 7. Normal user B cannot access /yonetim or /api/admin/moderation/* ---
      for (const adminRoute of ['/yonetim', '/yonetim/onay/ilanlar', `/yonetim/onay/${editSubmissionId}`]) {
        await pageB.goto(adminRoute);
        await expect(pageB.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toBeVisible();
        await expect(pageB.getByRole('navigation', { name: 'Yönetim menüsü' })).toHaveCount(0);
      }

      expect((await ctxB.request.get('/api/admin/moderation/queue')).status()).toBe(403);
      expect((await ctxB.request.get(`/api/admin/moderation/submissions/${editSubmissionId}`)).status()).toBe(403);
      expect(
        (
          await ctxB.request.post(`/api/admin/moderation/submissions/${editSubmissionId}/approve`, {
            headers: { Origin: ORIGIN },
            data: { expectedRevision: 3 },
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await ctxB.request.post(`/api/admin/moderation/submissions/${editSubmissionId}/reject`, {
            headers: { Origin: ORIGIN },
            data: { expectedRevision: 3, reason: 'Yetkisiz ret denemesi testi.' },
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await ctxB.request.post('/api/admin/moderation/remove', {
            headers: { Origin: ORIGIN },
            data: { target: 'LISTING', id: listingId, reason: 'Yetkisiz kaldırma denemesi.' },
          })
        ).status(),
      ).toBe(403);

      // --- 8. Admin removes the live listing with reason -> gone from public, A gets notification ---
      await adminPage.goto(`/yonetim/onaylanan?target=LISTING&q=${encodeURIComponent(editedTitle)}`);
      const approvedRow = adminPage.locator('tbody tr', { hasText: editedTitle }).first();
      await expect(approvedRow).toBeVisible();
      await approvedRow.locator('summary', { hasText: 'Yayından kaldır' }).click();
      await approvedRow.getByLabel('Kaldırma gerekçesi (kullanıcıya bildirilir)').fill(removalReason);
      await approvedRow.getByRole('button', { name: 'Yayından kaldır' }).click();
      await expect(approvedRow.getByRole('status')).toContainText('İçerik yayından kaldırıldı.');

      for (const [label, p] of [
        ['guest', guestPage],
        ['userB', pageB],
      ] as const) {
        await p.goto(`/kesfet?q=${encodeURIComponent(editedTitle)}`);
        await expect(
          p.locator(`a[href="/ilan/${listingId}"]`),
          `${label} should not see removed listing`,
        ).toHaveCount(0);

        await p.goto(`/ilan/${listingId}`);
        await expect(p.getByRole('main').getByRole('alert'), `${label} 404 on removed listing`).toContainText(
          /bulunamadı/i,
        );
        expect((await p.request.get(`/api/listings/${listingId}`)).status(), `${label} removed API 404`).toBe(404);
        if (uploadedImageUrl) {
          expect((await p.request.get(uploadedImageUrl)).status(), `${label} removed image 404`).toBe(404);
        }
      }

      await pageA.goto('/bildirimler');
      await expect(pageA.getByText(removalReason).first()).toBeVisible({ timeout: 15_000 });
      await pageA.goto('/profil/ilanlarim?tab=removed');
      await expect(pageA.getByRole('heading', { name: editedTitle })).toBeVisible();
      await expect(pageA.getByText(removalReason)).toBeVisible();

      // --- 9. Responsive overflow check (390px and 1440px) on İlanlarım & new moderation panel pages ---
      await mkdir(ARTIFACT_DIR, { recursive: true });
      const adminPagesToCheck = [
        '/yonetim',
        '/yonetim/onay/ilanlar',
        '/yonetim/onay/forum',
        `/yonetim/onay/${editSubmissionId}`,
        `/yonetim/onay/${firstSubmissionId}`,
        `/yonetim/onay/${approvedSubId}`,
        '/yonetim/onaylanan',
        '/yonetim/reddedilen',
        '/yonetim/kaldirilan',
        '/yonetim/denetim',
      ];
      const userListingPagesToCheck = [
        '/profil/ilanlarim',
        '/profil/ilanlarim?tab=pending',
        '/profil/ilanlarim?tab=rejected',
        '/profil/ilanlarim?tab=live',
        '/profil/ilanlarim?tab=removed',
      ];

      for (const vp of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        for (const route of adminPagesToCheck) {
          await assertNoOverflowAt(adminPage, vp.width, vp.height, route);
        }
        await adminPage.goto(`/yonetim/onay/${editSubmissionId}`);
        await expect(adminPage.getByRole('heading', { level: 1, name: editedTitle })).toBeVisible();
        await adminPage.screenshot({
          path: path.join(ARTIFACT_DIR, `admin-submission-${vp.width}.png`),
          fullPage: true,
        });

        for (const route of userListingPagesToCheck) {
          await assertNoOverflowAt(pageA, vp.width, vp.height, route);
        }
        await pageA.goto('/profil/ilanlarim');
        await expect(pageA.getByRole('heading', { name: editedTitle })).toBeVisible();
        await pageA.screenshot({
          path: path.join(ARTIFACT_DIR, `ilanlarim-${vp.width}.png`),
          fullPage: true,
        });
      }
    } finally {
      await guestCtx.close();
      await ctxA.close();
      await ctxB.close();
      await ctxAdmin.close();
    }
  });

  test('forum moderation: pending topic hidden until approved, replies publish immediately and can be reported into admin reports tab', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);

    const run = Date.now().toString(36);
    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const guestCtx = await browser.newContext(baseOptions);
    const ctxA = await browser.newContext(baseOptions);
    const ctxB = await browser.newContext(baseOptions);
    const ctxAdmin = await browser.newContext(baseOptions);

    try {
      await signInSynthetic(ctxA, { displayName: `Forum Üye A ${run}`, role: 'USER' });
      await signInSynthetic(ctxB, { displayName: `Forum Üye B ${run}`, role: 'USER' });
      await signInStaff(ctxAdmin, { displayName: `Forum Yönetici ${run}`, role: 'ADMIN' });

      const guestPage = await guestCtx.newPage();
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const adminPage = await ctxAdmin.newPage();

      // 1. A opens a new forum topic -> starts PENDING
      const topicTitle = `Sayısal Analiz Çalışma Notları ${run}`;
      const topicBody = `Vize öncesi çözüm paylaşımları için başlık açtım (${run}).`;

      await pageA.goto('/forum/yeni?kategori=ders-yardimi');
      await expect(pageA.getByText('Konun yönetici onayından sonra yayınlanacak.')).toBeVisible();
      const topicId = await createTopicViaUi(pageA, {
        title: topicTitle,
        body: topicBody,
        category: 'ders-yardimi',
      });

      await expect(pageA.getByRole('heading', { level: 1, name: topicTitle })).toBeVisible();
      await expect(pageA.getByRole('status').filter({ hasText: 'Konun incelemeye alındı' })).toBeVisible();

      // 2. B and Guest cannot see the pending topic in category, search, or direct URL
      for (const [label, p] of [
        ['guest', guestPage],
        ['userB', pageB],
      ] as const) {
        await p.goto('/forum/ders-yardimi');
        await expect(p.getByText(topicTitle), `${label} should not see pending topic in category`).toHaveCount(0);

        await p.goto(`/forum/ara?q=${encodeURIComponent(topicTitle)}`);
        await expect(p.getByText('Sonuç bulunamadı'), `${label} should see empty search state`).toBeVisible();
        await expect(
          p.getByRole('list', { name: 'Arama sonuçları' }),
          `${label} should not have search result list for pending topic`,
        ).toHaveCount(0);
        await expect(
          p.locator(`a[href*="/forum/konu/${topicId}"]`),
          `${label} should not find pending topic link in search`,
        ).toHaveCount(0);

        await p.goto(`/forum/konu/${topicId}`);
        await expect(
          p.getByRole('heading', { name: 'Bu forum sayfası bulunamadı' }),
          `${label} should get 404 on pending topic`,
        ).toBeVisible();
      }

      // 3. Admin approves the topic via /yonetim/onay/forum
      await approveSubmissionViaUi(adminPage, { target: 'FORUM_TOPIC', title: topicTitle });

      // 4. Now visible to B and Guest in category, search, and topic page
      for (const [label, p] of [
        ['guest', guestPage],
        ['userB', pageB],
      ] as const) {
        await p.goto('/forum/ders-yardimi');
        await expect(p.getByRole('link', { name: new RegExp(topicTitle) }).first(), `${label} category`).toBeVisible();

        await p.goto(`/forum/ara?q=${encodeURIComponent(topicTitle)}`);
        await expect(p.getByRole('list', { name: 'Arama sonuçları' }), `${label} search`).toContainText(topicTitle);

        await p.goto(`/forum/konu/${topicId}`);
        await expect(p.getByRole('heading', { level: 1, name: topicTitle }), `${label} detail`).toBeVisible();
      }

      // 5. B posts a reply -> appears immediately without pre-approval
      const replyB = `İlk yanıt B'den geldi, ön onaysız hemen görünüyor (${run}).`;
      await pageB.goto(`/forum/konu/${topicId}`);
      await pageB.getByLabel('Yanıtın').fill(replyB);
      await pageB.getByRole('button', { name: 'Yanıtla' }).click();
      await expect(pageB.locator('.forum-post', { hasText: replyB })).toBeVisible();

      // A immediately sees B's reply without any admin approval, and A posts a reply so B can also report a reply
      await pageA.goto(`/forum/konu/${topicId}`);
      await expect(pageA.locator('.forum-post', { hasText: replyB })).toBeVisible();

      const replyA = `Şikâyet testi için ikinci yanıt (${run}).`;
      await pageA.getByLabel('Yanıtın').fill(replyA);
      await pageA.getByRole('button', { name: 'Yanıtla' }).click();
      await expect(pageA.locator('.forum-post', { hasText: replyA })).toBeVisible();

      // 6. B reports A's reply via UI -> Admin sees it in /yonetim/raporlar?targetType=FORUM_POST
      const reportReason = `Bu forum yanıtında kural dışı dış bağlantı ve konu dışı yönlendirme var (${run}).`;
      await pageB.reload();
      const targetPost = pageB.locator('.forum-post', { hasText: replyA }).first();
      await expect(targetPost).toBeVisible();
      await targetPost.getByRole('button', { name: 'Bildir' }).click();
      await targetPost.getByLabel('Neden bildiriyorsun?').fill(reportReason);
      await targetPost.getByRole('button', { name: 'Bildirimi gönder' }).click();
      await expect(targetPost.getByRole('status')).toContainText('Bildirimin moderatörlere iletildi');

      await adminPage.goto('/yonetim/raporlar?targetType=FORUM_POST');
      await expect(adminPage.getByRole('heading', { level: 1, name: 'Raporlar' })).toBeVisible();
      await expect(adminPage.locator('article', { hasText: reportReason })).toBeVisible();

      // Check reports tab at 390px and 1440px for zero horizontal overflow
      for (const vp of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        await assertNoOverflowAt(adminPage, vp.width, vp.height, '/yonetim/raporlar?targetType=FORUM_POST');
      }
    } finally {
      await guestCtx.close();
      await ctxA.close();
      await ctxB.close();
      await ctxAdmin.close();
    }
  });
});
