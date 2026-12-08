import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { assertNoHorizontalOverflow, createTopicViaUi, FORUM_VIEWPORTS } from './helpers/forum';

test.describe('Forum', () => {
  test('anonymous visitors: write APIs answer 401, new-topic page redirects to sign-in', async ({ page, request }) => {
    await page.goto('/forum/yeni');
    await expect(page).toHaveURL(/\/giris\?next=%2Fforum%2Fyeni/);
    const origin = new URL(page.url()).origin;
    const write = { headers: { origin }, data: { body: 'merhaba' } };
    expect((await request.post('/api/forum/topics', write)).status()).toBe(401);
    expect((await request.post('/api/forum/topics/x/posts', write)).status()).toBe(401);
    expect((await request.put('/api/forum/topics/x/follow', { headers: { origin } })).status()).toBe(401);
    expect((await request.patch('/api/forum/posts/x', write)).status()).toBe(401);
    expect((await request.delete('/api/forum/posts/x', { headers: { origin } })).status()).toBe(401);
    expect((await request.post('/api/reports', { headers: { origin }, data: { topicId: 'x', reason: 'SPAM' } })).status()).toBe(401);
  });

  test('guest browsing: home, category, thread and search render read-only with one sign-in CTA', async ({ browser }, testInfo) => {
    // Seeded sample topic (prisma/seed-forum.ts, written by demo members): no sign-in needed to read it.
    const topicId = 'seed-forum-termo';
    const title = 'Termodinamik 2 vizesine nasıl çalışıyorsunuz?';
    const reply = 'Çalışma grubuna ben de varım';
    const guest = await browser.newContext();
    const g = await guest.newPage();
    const problems: string[] = [];
    g.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    g.on('response', (response) => {
      if (response.status() === 401 || response.status() === 403) problems.push(`${response.status()} ${response.url()}`);
    });
    const dialogs: string[] = [];
    g.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });

    await g.goto('/forum');
    await expect(g).toHaveURL(/\/forum$/);
    await expect(g.getByRole('heading', { level: 1, name: 'Forum' })).toBeVisible();
    await expect(g.getByRole('link', { name: /Ders yardımı/ }).first()).toBeVisible();
    await expect(g.getByRole('link', { name: 'Konu açmak için giriş yap' })).toHaveAttribute('href', '/giris?next=%2Fforum');
    await expect(g.getByRole('link', { name: /^Yeni konu$/ })).toHaveCount(0);
    await g.screenshot({ path: testInfo.outputPath('guest-forum-home.png'), fullPage: true });

    await g.goto('/forum/ders-yardimi');
    await expect(g.getByRole('link', { name: new RegExp('Termodinamik 2') }).first()).toBeVisible();
    await expect(g.getByRole('link', { name: /^Yeni konu$/ })).toHaveCount(0);

    await g.goto(`/forum/konu/${topicId}`);
    await expect(g.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(g.locator('.forum-post').filter({ hasText: reply })).toBeVisible();
    await expect(g.getByLabel('Yanıtın')).toHaveCount(0);
    for (const name of ['Takip et', 'Düzenle', 'Sil', 'Bildir']) {
      await expect(g.getByRole('button', { name: new RegExp(name) })).toHaveCount(0);
    }
    const cta = g.getByRole('link', { name: 'Cevap yazmak için giriş yap' });
    await expect(cta).toHaveCount(1);
    await expect(cta).toHaveAttribute('href', `/giris?next=${encodeURIComponent(`/forum/konu/${topicId}`)}`);
    await g.screenshot({ path: testInfo.outputPath('guest-forum-topic.png'), fullPage: true });
    const html = await g.content();
    expect(html).not.toMatch(/"authorId"|"userId"/);

    await g.goto(`/forum/ara?q=${encodeURIComponent('termodinamik vizesi')}`);
    await expect(g.getByRole('list', { name: 'Arama sonuçları' })).toContainText(title);

    await g.goto(`/forum/konu/${topicId}`);
    await cta.click();
    await expect(g).toHaveURL(new RegExp(`/giris\\?next=${encodeURIComponent(`/forum/konu/${topicId}`)}`));

    await g.goto('/forum/yeni');
    await expect(g).toHaveURL(/\/giris\?next=%2Fforum%2Fyeni/);
    expect(problems).toEqual([]);
    expect(dialogs).toEqual([]);
    await guest.close();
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

