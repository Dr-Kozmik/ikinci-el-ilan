import { expect, test } from '@playwright/test';
import { isMinioAvailable } from './helpers/fixtures';
import { approveTargetViaAdminApi } from './helpers/moderation';
import { signInSynthetic } from './helpers/session';

const PDF = Buffer.from('%PDF-1.7\n% kampus360 e2e\n1 0 obj <<>> endobj\n%%EOF\n');

test.describe('Forum attachments', () => {
  test('a member attaches a PDF to a new topic; it shows after admin approval and guests are asked to sign in', async ({ browser }) => {
    test.skip(!(await isMinioAvailable()), 'MinIO is required for file storage.');
    const authorContext = await browser.newContext();
    const readerContext = await browser.newContext();
    const adminContext = await browser.newContext();
    const guestContext = await browser.newContext();
    try {
      await signInSynthetic(authorContext, { displayName: 'Ek Yazari' });
      await signInSynthetic(readerContext, { displayName: 'Ek Okuru' });
      await signInSynthetic(adminContext, { displayName: 'Ek Yonetici', role: 'ADMIN' });
      const author = await authorContext.newPage();

      await author.goto('/forum/yeni');
      await author.getByLabel('Başlık').fill(`Mukavemet formül kağıdı ${Date.now()}`);
      await author.getByLabel('Konu metni').fill('Final için hazırladığım formül kağıdını ekte paylaşıyorum.');
      await author.locator('#topic-attachments').setInputFiles({ name: 'Formul Kagidi.pdf', mimeType: 'application/pdf', buffer: PDF });
      await expect(author.getByText('Formul Kagidi.pdf')).toBeVisible();
      await author.getByRole('button', { name: 'Onaya gönder' }).click();
      await author.waitForURL(/\/forum\/konu\/[^/]+$/, { timeout: 20_000 });
      const topicId = new URL(author.url()).pathname.split('/').pop()!;

      // Pending: the attachment exists but readers cannot fetch it yet.
      const pendingTopic = await (await authorContext.request.get(`/api/forum/topics/${topicId}`)).json();
      const attachmentId = pendingTopic.attachments[0].id as string;
      expect((await readerContext.request.get(`/api/forum/attachments/${attachmentId}`)).status()).toBe(404);

      await approveTargetViaAdminApi(adminContext, { target: 'FORUM_TOPIC', targetId: topicId });

      const reader = await readerContext.newPage();
      await reader.goto(`/forum/konu/${topicId}`);
      await expect(reader.getByText('Formul Kagidi.pdf')).toBeVisible();
      const download = await readerContext.request.get(`/api/forum/attachments/${attachmentId}`);
      expect(download.status()).toBe(200);
      expect(download.headers()['content-disposition']).toContain('attachment');
      expect(download.headers()['x-content-type-options']).toBe('nosniff');

      const guest = await guestContext.newPage();
      await guest.goto(`/forum/konu/${topicId}`);
      await expect(guest.getByText('Formul Kagidi.pdf')).toBeVisible();
      expect((await guestContext.request.get(`/api/forum/attachments/${attachmentId}`)).status()).toBe(401);
    } finally {
      await Promise.all([authorContext.close(), readerContext.close(), adminContext.close(), guestContext.close()]);
    }
  });
});
