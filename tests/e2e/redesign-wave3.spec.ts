import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { E2E_BASE_URL, getE2eDatabaseUrl } from './helpers/env';
import { isMinioAvailable } from './helpers/fixtures';
import { assertNoHorizontalOverflow } from './helpers/forum';
import { approveSubmissionViaUi, signInStaff } from './helpers/moderation';
import { signInSynthetic } from './helpers/session';

const ORIGIN = E2E_BASE_URL;
const FORBIDDEN_COPY = /takas|satış|satıl|fiyat|pazarlık|ikinci el/i;

function buildMinimalPdfBuffer(label: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\n% ${label}\n%%EOF\n`,
    'utf-8',
  );
}

test.describe('Kampüs360 Wave 3 — Digital listings, Taleplerim, profile, favorites, and settings', () => {
  test('digital listing end-to-end: upload PDF -> submit -> pending isolation -> admin approve -> member downloads, guest sees login CTA & 401', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const minioReady = await isMinioAvailable();
    test.skip(!minioReady, 'MinIO is required for end-to-end digital file upload and download.');

    const run = randomUUID().slice(0, 8);
    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const guestCtx = await browser.newContext(baseOptions);
    const ctxOwner = await browser.newContext(baseOptions);
    const ctxMember = await browser.newContext(baseOptions);
    const ctxAdmin = await browser.newContext(baseOptions);

    try {
      await signInSynthetic(ctxOwner, { displayName: `Dijital Paylaşan ${run}`, role: 'USER' });
      await signInSynthetic(ctxMember, { displayName: `Dijital İndiren ${run}`, role: 'USER' });
      await signInStaff(ctxAdmin, { displayName: `Dijital Yönetici ${run}`, role: 'ADMIN' });

      const guestPage = await guestCtx.newPage();
      const ownerPage = await ctxOwner.newPage();
      const memberPage = await ctxMember.newPage();
      const adminPage = await ctxAdmin.newPage();

      const digitalTitle = `Termodinamik II Özet PDF ${run}`;
      const pdfBytes = buildMinimalPdfBuffer(`kampus360-${run}`);

      // 1. Owner creates a DIGITAL listing, uploads PDF, confirms rights, submits for approval
      await ownerPage.goto('/ilan/yeni');
      await expect(ownerPage.getByLabel('İlan başlığı')).toBeVisible();
      await ownerPage.locator('select[name="category"]').selectOption('DIGITAL');
      await expect(ownerPage.locator('input[aria-label="Dijital dosya yükle"]')).toBeVisible();

      await ownerPage.locator('input[aria-label="Dijital dosya yükle"]').setInputFiles({
        name: `termo-ozet-${run}.pdf`,
        mimeType: 'application/pdf',
        buffer: pdfBytes,
      });
      await expect(ownerPage.getByText(`termo-ozet-${run}.pdf`)).toBeVisible({ timeout: 20_000 });

      await ownerPage.getByLabel('İlan başlığı').fill(digitalTitle);
      await ownerPage
        .locator('textarea[name="description"]')
        .fill(`Termodinamik II vize ve final özet notları PDF paylaşımı (${run}).`);
      await ownerPage.locator('input[name="rightsConfirmed"]').check();

      await ownerPage.getByRole('button', { name: 'Onaya gönder' }).click();
      await expect(
        ownerPage.getByText('İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.'),
      ).toBeVisible({ timeout: 15_000 });

      const viewListingLink = ownerPage.getByRole('link', { name: 'İlanı görüntüle' }).first();
      const listingHref = await viewListingLink.getAttribute('href');
      expect(listingHref).toMatch(/^\/ilan\/[^/]+$/);
      const listingId = listingHref!.split('/').pop()!;

      // Fetch owner's listing detail API to get the exact file downloadUrl
      const ownerDetailRes = await ctxOwner.request.get(`${ORIGIN}/api/listings/${encodeURIComponent(listingId)}`);
      expect(ownerDetailRes.status()).toBe(200);
      const ownerDetail = (await ownerDetailRes.json()) as {
        files: Array<{ id: string; originalName: string; downloadUrl: string }>;
      };
      expect(ownerDetail.files.length).toBe(1);
      const fileDownloadUrl = ownerDetail.files[0].downloadUrl;

      // 2. While PENDING, guest and other member cannot read listing or download file
      const pendingMemberDetail = await ctxMember.request.get(`${ORIGIN}/api/listings/${encodeURIComponent(listingId)}`);
      expect(pendingMemberDetail.status()).toBe(404);
      const pendingMemberDownload = await ctxMember.request.get(`${ORIGIN}${fileDownloadUrl}`);
      expect(pendingMemberDownload.status()).toBe(404);
      const pendingGuestDownload = await guestCtx.request.get(`${ORIGIN}${fileDownloadUrl}`);
      expect(pendingGuestDownload.status()).toBe(401);

      // 3. Admin approves submission via moderation queue UI
      await approveSubmissionViaUi(adminPage, { target: 'LISTING', title: digitalTitle });

      // 4. After approval, member views detail, sees no "Talip ol", downloads PDF with secure headers
      await memberPage.goto(`/ilan/${encodeURIComponent(listingId)}`);
      await expect(memberPage.getByRole('heading', { level: 1, name: digitalTitle })).toBeVisible();
      await expect(memberPage.getByText(`termo-ozet-${run}.pdf`)).toBeVisible();
      await expect(memberPage.getByRole('button', { name: /Talip ol/i })).toHaveCount(0);

      const downloadLink = memberPage.getByRole('link', { name: 'Dosyayı indir' }).first();
      await expect(downloadLink).toBeVisible();
      await expect(downloadLink).toHaveAttribute('href', fileDownloadUrl);

      const downloadRes = await ctxMember.request.get(`${ORIGIN}${fileDownloadUrl}`);
      expect(downloadRes.status()).toBe(200);
      expect(downloadRes.headers()['content-disposition']).toMatch(/attachment/i);
      expect(downloadRes.headers()['x-content-type-options']).toBe('nosniff');
      expect(downloadRes.headers()['cache-control']).toContain('no-store');
      const downloadedBody = await downloadRes.body();
      expect(downloadedBody.toString('utf-8')).toContain(`%PDF-1.4`);
      expect(downloadedBody.toString('utf-8')).toContain(`kampus360-${run}`);

      // 5. Guest sees listing detail and login CTA instead of download button; direct download is 401
      await guestPage.goto(`/ilan/${encodeURIComponent(listingId)}`);
      await expect(guestPage.getByRole('heading', { level: 1, name: digitalTitle })).toBeVisible();
      await expect(guestPage.getByRole('link', { name: 'Dosyayı indir' })).toHaveCount(0);
      await expect(guestPage.getByText(/Dosyaları indirmek için kampüs e-postanla giriş yap/i)).toBeVisible();
      const guestDownloadRes = await guestCtx.request.get(`${ORIGIN}${fileDownloadUrl}`);
      expect(guestDownloadRes.status()).toBe(401);
    } finally {
      await Promise.all([guestCtx.close(), ctxOwner.close(), ctxMember.close(), ctxAdmin.close()]);
    }
  });

  test('Taleplerim (/profil/talepler): incoming/outgoing tabs, accept, withdraw, cancel, chat link, guest gate & responsive', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const run = randomUUID().slice(0, 8);
    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const guestCtx = await browser.newContext(baseOptions);
    const ctxSeller = await browser.newContext(baseOptions);
    const ctxBuyer1 = await browser.newContext(baseOptions);
    const ctxBuyer2 = await browser.newContext(baseOptions);
    const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });

    let listingId = '';
    try {
      const seller = await signInSynthetic(ctxSeller, { displayName: `Talep Sahibi ${run}`, role: 'USER' });
      const buyer1 = await signInSynthetic(ctxBuyer1, { displayName: `Birinci Talip ${run}`, role: 'USER' });
      const buyer2 = await signInSynthetic(ctxBuyer2, { displayName: `İkinci Talip ${run}`, role: 'USER' });

      const campus = await db.university.findFirstOrThrow({ orderBy: { slug: 'asc' }, select: { id: true } });
      const listingTitle = `Statik Ders Kitabı ${run}`;
      const listing = await db.listing.create({
        data: {
          universityId: campus.id,
          sellerId: seller.userId,
          category: 'BOOK',
          materialType: 'PHYSICAL',
          title: listingTitle,
          description: 'Temiz kullanılmış statik ders kitabı, elden teslim.',
          condition: 'GOOD',
          priceMode: 'FREE',
          priceKurus: 0,
          status: 'ACTIVE',
          moderationStatus: 'APPROVED',
          publishedAt: new Date(),
          submittedAt: new Date(),
        },
        select: { id: true },
      });
      listingId = listing.id;

      // Guest gate on /profil/talepler
      const guestPage = await guestCtx.newPage();
      await guestPage.goto('/profil/talepler');
      const gate = guestPage.getByTestId('login-required');
      await expect(gate).toBeVisible();
      await expect(gate.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute(
        'href',
        `/giris?next=${encodeURIComponent('/profil/talepler')}`,
      );

      // Both buyers create interest requests on the listing
      for (const buyerCtx of [ctxBuyer1, ctxBuyer2]) {
        const convRes = await buyerCtx.request.post(`${ORIGIN}/api/conversations`, {
          headers: { origin: ORIGIN },
          data: { listingId },
        });
        expect(convRes.status()).toBe(200);
        const { id: convId } = (await convRes.json()) as { id: string };
        const offerRes = await buyerCtx.request.post(`${ORIGIN}/api/conversations/${encodeURIComponent(convId)}/offers`, {
          headers: { origin: ORIGIN },
          data: { clientOfferId: randomUUID() },
        });
        expect(offerRes.status()).toBe(200);
      }

      // Buyer 2 checks Gönderdiğim talepler and withdraws their request
      const buyer2Page = await ctxBuyer2.newPage();
      await buyer2Page.goto('/profil/talepler');
      await expect(buyer2Page.getByRole('heading', { level: 1, name: 'Taleplerim' })).toBeVisible();
      const outgoingTab2 = buyer2Page.getByRole('tab', { name: /Gönderdiğim talepler/i });
      await outgoingTab2.click();
      await expect(outgoingTab2).toHaveAttribute('aria-selected', 'true');
      await expect(buyer2Page.getByText(listingTitle)).toBeVisible();
      await expect(buyer2Page.getByRole('link', { name: 'Sohbete git' })).toBeVisible();

      await buyer2Page.getByRole('button', { name: 'Talebi iptal et' }).click();
      await expect(buyer2Page.getByText('Geri çekildi')).toBeVisible({ timeout: 15_000 });

      // Buyer 1 sees their pending outgoing request
      const buyer1Page = await ctxBuyer1.newPage();
      await buyer1Page.goto('/profil/talepler?direction=outgoing');
      await expect(buyer1Page.getByRole('tab', { name: /Gönderdiğim talepler/i })).toHaveAttribute('aria-selected', 'true');
      await expect(buyer1Page.getByText(listingTitle)).toBeVisible();
      await expect(buyer1Page.getByText('Bekliyor')).toBeVisible();

      // Seller opens /profil/talepler, sees incoming requests, accepts buyer 1's request, then cancels agreement
      const sellerPage = await ctxSeller.newPage();
      await sellerPage.goto('/profil/talepler');
      const incomingTab = sellerPage.getByRole('tab', { name: /Gelen talepler/i });
      await expect(incomingTab).toHaveAttribute('aria-selected', 'true');
      await expect(sellerPage.getByText(listingTitle).first()).toBeVisible();
      await expect(sellerPage.getByText(buyer1.displayName)).toBeVisible();
      await expect(sellerPage.getByText(buyer2.displayName)).toBeVisible();

      // Copy & responsive checks on /profil/talepler
      const visibleText = await sellerPage.evaluate(() => document.body.innerText);
      expect(visibleText.match(FORBIDDEN_COPY)).toBeNull();
      await assertNoHorizontalOverflow(sellerPage, '/profil/talepler @1440px');
      await sellerPage.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(sellerPage, '/profil/talepler @360px');
      await sellerPage.setViewportSize({ width: 1440, height: 900 });

      // Accept buyer 1's pending offer
      await sellerPage.getByRole('button', { name: 'Kabul et' }).click();
      await expect(sellerPage.getByText('Kabul edildi', { exact: true })).toBeVisible({ timeout: 15_000 });
      const cancelAgreementBtn = sellerPage.getByRole('button', { name: 'Anlaşmayı iptal et' });
      await expect(cancelAgreementBtn).toBeVisible();

      // Cancel agreement
      await cancelAgreementBtn.click();
      await expect(sellerPage.getByText('İptal edildi', { exact: true })).toBeVisible({ timeout: 15_000 });
    } finally {
      if (listingId) {
        await db.listing.updateMany({ where: { id: listingId }, data: { acceptedOfferId: null } });
        await db.offer.deleteMany({ where: { listingId } });
        await db.conversation.deleteMany({ where: { listingId } });
        await db.listing.deleteMany({ where: { id: listingId } });
      }
      await db.$disconnect();
      await Promise.all([guestCtx.close(), ctxSeller.close(), ctxBuyer1.close(), ctxBuyer2.close()]);
    }
  });

  test('profile fields, public profile approved-only listings, unavailable favorites mask, and settings password change', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const run = randomUUID().slice(0, 8);
    const baseOptions = {
      baseURL: testInfo.project.use.baseURL ?? ORIGIN,
      viewport: { width: 1440, height: 900 },
      locale: 'tr-TR',
      timezoneId: 'Europe/Istanbul',
    };

    const ctxA = await browser.newContext(baseOptions);
    const ctxB = await browser.newContext(baseOptions);
    const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });

    const createdListingIds: string[] = [];
    try {
      const userA = await signInSynthetic(ctxA, { displayName: `Profil Sahibi ${run}`, role: 'USER' });
      const userB = await signInSynthetic(ctxB, { displayName: `Profil Ziyaretçi ${run}`, role: 'USER' });
      const campus = await db.university.findFirstOrThrow({ orderBy: { slug: 'asc' }, select: { id: true } });

      const approvedTitle = `Onaylı Mühendislik Notu ${run}`;
      const pendingTitle = `Onaysız Taslak Kitap ${run}`;
      const bioText = `Mühendislik ders notlarımı ve kitaplarımı paylaşıyorum (${run}).`;

      const [approvedListing, pendingListing] = await Promise.all([
        db.listing.create({
          data: {
            universityId: campus.id,
            sellerId: userA.userId,
            category: 'NOTES',
            materialType: 'PHYSICAL',
            title: approvedTitle,
            description: 'Onaylı ve yayında olan ders notu paylaşımı.',
            condition: 'LIKE_NEW',
            priceMode: 'FREE',
            priceKurus: 0,
            status: 'ACTIVE',
            moderationStatus: 'APPROVED',
            publishedAt: new Date(),
            submittedAt: new Date(),
          },
          select: { id: true },
        }),
        db.listing.create({
          data: {
            universityId: campus.id,
            sellerId: userA.userId,
            category: 'BOOK',
            materialType: 'PHYSICAL',
            title: pendingTitle,
            description: 'Henüz yönetici onayı bekleyen kitap paylaşımı.',
            condition: 'GOOD',
            priceMode: 'FREE',
            priceKurus: 0,
            status: 'ACTIVE',
            moderationStatus: 'PENDING',
            submittedAt: new Date(),
          },
          select: { id: true },
        }),
      ]);
      createdListingIds.push(approvedListing.id, pendingListing.id);

      // 1. User A checks profile menu and updates studentStatus, classYear, bio
      const pageA = await ctxA.newPage();
      await pageA.goto('/profil');
      const profileMenu = pageA.getByRole('navigation', { name: 'Profil menüsü' });
      await expect(profileMenu).toBeVisible();
      for (const label of [
        'İlanlarım',
        'Taleplerim',
        'Favorilerim',
        'Forum paylaşımlarım',
        'Profili düzenle',
        'Ayarlar',
      ]) {
        await expect(profileMenu.getByRole('link', { name: label })).toBeVisible();
      }
      await expect(profileMenu.getByRole('button', { name: 'Çıkış yap' })).toBeVisible();

      await pageA.locator('select[name="studentStatus"]').selectOption('STUDENT');
      await pageA.locator('select[name="classYear"]').selectOption('3');
      await pageA.locator('textarea[name="bio"]').fill(bioText);
      await pageA.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
      await expect(pageA.getByText('Profil bilgilerin güncellendi.')).toBeVisible({ timeout: 15_000 });
      await expect(pageA.getByText('Öğrenci · 3. sınıf').first()).toBeVisible();
      await expect(pageA.getByText(bioText).first()).toBeVisible();

      // 2. User B views User A's public profile -> sees public fields and ONLY approved live listing
      const pageB = await ctxB.newPage();
      await pageB.goto(`/profil/${encodeURIComponent(userA.userId)}`);
      await expect(pageB.getByText('Öğrenci · 3. sınıf')).toBeVisible();
      await expect(pageB.getByText(bioText)).toBeVisible();
      await expect(pageB.getByText(approvedTitle)).toBeVisible();
      await expect(pageB.getByText(pendingTitle)).toHaveCount(0);

      // 3. User B favorites the approved listing, then it becomes REMOVED -> favorites shows "Artık yayında değil" + Kaldır
      const favRes = await ctxB.request.put(`${ORIGIN}/api/favorites/${encodeURIComponent(approvedListing.id)}`, {
        headers: { origin: ORIGIN },
        data: { favorite: true },
      });
      expect(favRes.status()).toBe(200);

      await db.listing.update({
        where: { id: approvedListing.id },
        data: { moderationStatus: 'REMOVED', removalReason: 'Test kaldırma.' },
      });

      await pageB.goto('/kaydedilenler');
      await expect(pageB.getByText('Artık yayında değil')).toBeVisible({ timeout: 15_000 });
      await expect(pageB.getByText(approvedTitle)).toHaveCount(0);
      await pageB.getByRole('button', { name: 'Kaldır' }).click();
      await expect(pageB.getByText('Henüz kaydettiğin ilan yok')).toBeVisible({ timeout: 15_000 });
      await expect(pageB.getByRole('link', { name: 'İlanları keşfet' })).toHaveAttribute('href', '/kesfet');

      // 4. User B sets initial password and then changes password in /ayarlar
      const firstPassword = `KampusIlkSifre!${run}`;
      const secondPassword = `KampusYeniSifre!${run}`;
      await pageB.goto('/ayarlar');
      await expect(pageB.getByRole('heading', { name: 'Şifre ve güvenlik' })).toBeVisible();

      await pageB.locator('input[name="newPassword"]').fill(firstPassword);
      await pageB.locator('input[name="confirmNewPassword"]').fill(firstPassword);
      await pageB.getByRole('button', { name: 'Şifre oluştur' }).click();
      await expect(pageB.getByText(/Şifren oluşturuldu/i)).toBeVisible({ timeout: 15_000 });

      // Now change password form is shown
      await pageB.locator('input[name="currentPassword"]').fill(firstPassword);
      await pageB.locator('input[name="newPassword"]').fill(secondPassword);
      await pageB.locator('input[name="confirmNewPassword"]').fill(secondPassword);
      await pageB.getByRole('button', { name: 'Şifreyi güncelle' }).click();
      await expect(pageB.getByText(/Şifren güncellendi/i)).toBeVisible({ timeout: 15_000 });

      // Verify old password fails and new password succeeds via API
      const oldLogin = await ctxB.request.post(`${ORIGIN}/api/auth/sign-in/email`, {
        headers: { origin: ORIGIN },
        data: { email: userB.email, password: firstPassword },
      });
      expect(oldLogin.status()).toBe(401);
      const newLogin = await ctxB.request.post(`${ORIGIN}/api/auth/sign-in/email`, {
        headers: { origin: ORIGIN },
        data: { email: userB.email, password: secondPassword },
      });
      expect(newLogin.status()).toBe(200);
    } finally {
      if (createdListingIds.length > 0) {
        await db.favorite.deleteMany({ where: { listingId: { in: createdListingIds } } });
        await db.listing.deleteMany({ where: { id: { in: createdListingIds } } });
      }
      await db.$disconnect();
      await Promise.all([ctxA.close(), ctxB.close()]);
    }
  });
});
