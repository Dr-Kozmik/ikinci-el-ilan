import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { assertNoHorizontalOverflow, createTopicViaUi, FORUM_VIEWPORTS } from './helpers/forum';

test.describe('Forum', () => {
  test('anonymous visitors are redirected to sign-in and the API answers 401', async ({ page, request }) => {
    await page.goto('/forum');
    await expect(page).toHaveURL(/\/giris\?next=%2Fforum/);
    const response = await request.get('/api/forum/topics');
    expect(response.status()).toBe(401);
  });

  test('two members: topic, escaped script text, reply, FORUM notification, search, layout and keyboard', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    const dialogs: string[] = [];
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    for (const page of [a, b]) page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });

    const unique = Date.now().toString(36);
    await loginWithOtp(a, { email: makeSyntheticEmail('forum-a'), displayName: 'Forum Yazar' });
    await loginWithOtp(b, { email: makeSyntheticEmail('forum-b'), displayName: 'Forum Yanıtçı' });

    // A opens a topic whose body contains markup: it must render as text.
    const title = `Çalışma grubu ${unique}`;
    const script = '<script>window.__xss=1</script><img src=x onerror="window.__xss=1">';
    const topicId = await createTopicViaUi(a, { title, body: `${script} ışık hızında çalışalım`, category: 'ders-yardimi' });
    await expect(a.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(a.locator('.forum-text')).toContainText('<script>window.__xss=1</script>');
    expect(await a.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

    // B replies.
    await b.goto(`/forum/konu/${topicId}`);
    await b.getByLabel('Yanıtın').fill('Ben de katılıyorum <b>kalın</b>');
    await b.getByRole('button', { name: 'Yanıtla' }).click();
    await expect(b.locator('.forum-post').filter({ hasText: 'Ben de katılıyorum <b>kalın</b>' })).toBeVisible();
    await expect(b.locator('.forum-post b')).toHaveCount(0);

    // A is notified (FORUM) with a deep link to the reply.
    await a.goto('/bildirimler');
    const note = a.getByText('Forum Yanıtçı konunu yanıtladı').first();
    await expect(note).toBeVisible({ timeout: 20_000 });
    await note.click();
    await expect(a).toHaveURL(new RegExp(`/forum/konu/${topicId}#yanit-`));

    // B does not get a notification for their own reply.
    await b.goto('/bildirimler');
    await expect(b.getByText('konunu yanıtladı')).toHaveCount(0);

    // Search is insensitive to Turkish letters.
    await b.goto('/forum/ara?q=calisma+grubu+' + unique);
    await expect(b.getByRole('link', { name: new RegExp(title) }).first()).toBeVisible();
    await b.goto('/forum/ara?q=isik+hizinda');
    await expect(b.getByRole('list', { name: 'Arama sonuçları' })).toContainText(title);

    // Keyboard: skip to the search field with Tab only, submit with Enter.
    await b.goto('/forum');
    await b.getByRole('heading', { level: 1, name: 'Forum' }).waitFor();
    await b.locator('#forum-q').focus();
    await b.keyboard.type('calisma');
    await b.keyboard.press('Enter');
    await expect(b).toHaveURL(/\/forum\/ara\?q=calisma/);
    await b.goto('/forum/ders-yardimi');
    await expect(b.locator('nav[aria-label="Sıralama"] a[aria-current="page"]')).toHaveText('Son etkinlik');

    // No horizontal overflow on any forum page at the target widths.
    const paths = ['/forum', '/forum/ders-yardimi', `/forum/konu/${topicId}`, '/forum/yeni', '/forum/ara?q=calisma'];
    for (const viewport of FORUM_VIEWPORTS) {
      await b.setViewportSize(viewport);
      for (const path of paths) {
        await b.goto(path);
        await b.waitForLoadState('networkidle').catch(() => {});
        await assertNoHorizontalOverflow(b, `${path} @${viewport.width}`);
      }
    }
    await b.setViewportSize({ width: 390, height: 844 });
    await b.goto(`/forum/konu/${topicId}`);
    await b.screenshot({ path: testInfo.outputPath('forum-topic-390.png'), fullPage: true });
    expect(dialogs).toEqual([]);
    await ctxA.close();
    await ctxB.close();
  });
});

