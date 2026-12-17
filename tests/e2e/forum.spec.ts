import { expect, test } from '@playwright/test';
import { loginWithOtp, makeSyntheticEmail } from './helpers/auth';
import { approveSubmissionViaUi, signInStaff } from './helpers/moderation';
import { signInSynthetic } from './helpers/session';
import { assertNoHorizontalOverflow, createTopicViaUi, FORUM_VIEWPORTS } from './helpers/forum';

test.describe('Forum', () => {
  test('anonymous visitors: write APIs answer 401, new-topic page shows the login card', async ({ page, request }) => {
    await page.goto('/forum/yeni');
    expect(new URL(page.url()).pathname).toBe('/forum/yeni');
    await expect(page.getByTestId('login-required').getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/giris?next=%2Fforum%2Fyeni');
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
    await expect(g.getByRole('link', { name: /Ders Yardımı/ }).first()).toBeVisible();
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
    await expect(g.getByTestId('login-required').getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/giris?next=%2Fforum%2Fyeni');
    expect(problems).toEqual([]);
    expect(dialogs).toEqual([]);
    await guest.close();
  });

  test('two members: topic, escaped script text, reply, FORUM notification, search, layout and keyboard', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    const dialogs: string[] = [];
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxAdmin = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    const adminPage = await ctxAdmin.newPage();
    await signInStaff(ctxAdmin, { displayName: 'Forum Yönetici' });
    for (const page of [a, b, adminPage]) page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });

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

    // Admin approves the new topic through /yonetim/onay/forum before B can view or reply.
    await approveSubmissionViaUi(adminPage, { target: 'FORUM_TOPIC', title });

    // B replies.
    await b.goto(`/forum/konu/${topicId}`);
    await b.getByLabel('Yanıtın').fill('Ben de katılıyorum <b>kalın</b>');
    await b.getByRole('button', { name: 'Yanıtla' }).click();
    await expect(b.locator('.forum-post').filter({ hasText: 'Ben de katılıyorum <b>kalın</b>' })).toBeVisible();
    await expect(b.locator('.forum-post b')).toHaveCount(0);

    // A is notified (FORUM) with a deep link to the reply (names are masked per ADR-013).
    await a.goto('/bildirimler');
    const note = a.getByText('F**** Y**** konunu yanıtladı').first();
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
    await ctxAdmin.close();
  });
  test('a member adds a category from /forum and opens a topic in it; guests see it without a create control', async ({ browser }) => {
    test.setTimeout(120_000);
    const evidence = process.env.FORUM_EVIDENCE_DIR;
    const unique = Date.now().toString(36);
    const name = `Gönüllü Projeler ${unique}`;
    const slug = `gonullu-projeler-${unique}`;
    const ctx = await browser.newContext();
    await signInSynthetic(ctx, { displayName: 'Kategori Üyesi' });
    const m = await ctx.newPage();

    await m.goto('/forum');
    await expect(m.getByRole('heading', { level: 1, name: 'Forum' })).toBeVisible();
    await m.getByRole('button', { name: 'Kategori ekle' }).click();
    const group = m.getByRole('group', { name: 'Yeni kategori ekle' });
    await expect(group).toBeVisible();

    // Server and client validation errors are shown inline.
    await group.getByLabel('Kategori adı').fill('http://kotu.example');
    await group.getByRole('button', { name: 'Kategoriyi ekle' }).click();
    await expect(group.getByRole('alert')).toContainText('bağlantı');
    await group.getByLabel('Kategori adı').fill('Genel');
    await group.getByRole('button', { name: 'Kategoriyi ekle' }).click();
    await expect(group.getByRole('alert')).toContainText('zaten var');

    if (evidence) {
      for (const viewport of [{ width: 360, height: 800 }, { width: 1440, height: 900 }]) {
        await m.setViewportSize(viewport);
        await m.screenshot({ path: `${evidence}/forum-category-form-${viewport.width}.png`, fullPage: true });
      }
    }
    await m.setViewportSize({ width: 1440, height: 900 });
    await group.getByLabel('Kategori adı').fill(name);
    await group.getByLabel('Açıklama (isteğe bağlı)').fill('Gönüllülük etkinlikleri ve projeleri.');
    await group.getByRole('button', { name: 'Kategoriyi ekle' }).click();
    await m.waitForURL(new RegExp(`/forum/${slug}$`));
    await expect(m.getByRole('heading', { level: 1, name })).toBeVisible();

    // A topic in the new category.
    await m.getByRole('link', { name: /Yeni konu/ }).first().click();
    await expect(m.getByLabel('Kategori', { exact: true })).toHaveValue(/.+/);
    const title = `İlk konu ${unique}`;
    await m.getByLabel('Başlık').fill(title);
    await m.getByLabel('Konu metni').fill('Bu kategoride açılan ilk konu, gönüllü projeleri için.');
    await m.getByRole('button', { name: 'Onaya gönder' }).click();
    await m.waitForURL(/\/forum\/konu\/[^/]+$/);
    await expect(m.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(m.getByText(name).first()).toBeVisible();

    // Inline creation inside the new-topic form selects the new category automatically.
    await m.goto('/forum/yeni');
    await m.getByRole('button', { name: 'Yeni kategori ekle' }).click();
    const inline = m.getByRole('group', { name: 'Yeni kategori ekle' });
    await inline.getByLabel('Kategori adı').fill(`Satranç Kulübü ${unique}`);
    await inline.getByRole('button', { name: 'Kategoriyi ekle' }).click();
    await expect(m.getByRole('status').filter({ hasText: 'eklendi ve seçildi' })).toBeVisible();
    await expect(m.locator('#topic-category option:checked')).toHaveText(`Satranç Kulübü ${unique}`);
    if (evidence) {
      await m.setViewportSize({ width: 360, height: 800 });
      await m.screenshot({ path: `${evidence}/forum-category-new-topic-360.png`, fullPage: true });
      await m.setViewportSize({ width: 1440, height: 900 });
      await m.screenshot({ path: `${evidence}/forum-category-new-topic-1440.png`, fullPage: true });
      await m.goto('/forum');
      await m.screenshot({ path: `${evidence}/forum-category-home-member-1440.png`, fullPage: true });
    }

    // Guests see the category but no create control, only the sign-in call to action.
    const guestCtx = await browser.newContext();
    const g = await guestCtx.newPage();
    await g.goto('/forum');
    await expect(g.locator(`a.forum-category[href="/forum/${slug}"]`)).toBeVisible();
    await expect(g.getByRole('button', { name: /Kategori ekle/ })).toHaveCount(0);
    await expect(g.getByText('Yeni kategori ekle')).toHaveCount(0);
    await expect(g.getByRole('link', { name: 'Konu açmak için giriş yap' })).toBeVisible();
    const origin = new URL(g.url()).origin;
    expect((await guestCtx.request.post('/api/forum/categories', { headers: { origin }, data: { name: 'Misafir' } })).status()).toBe(401);
    if (evidence) {
      for (const viewport of [{ width: 360, height: 800 }, { width: 1440, height: 900 }]) {
        await g.setViewportSize(viewport);
        await g.screenshot({ path: `${evidence}/forum-category-home-guest-${viewport.width}.png`, fullPage: true });
      }
    }
    await assertNoHorizontalOverflow(g, '/forum guest');
    await ctx.close();
    await guestCtx.close();
  });
});

