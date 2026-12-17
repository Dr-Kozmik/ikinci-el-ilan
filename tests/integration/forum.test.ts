import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveTopicForTest, createFactories, createTestDb } from '../helpers/factories';

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = url;
if ((process.env.BETTER_AUTH_SECRET ?? '').length < 32) {
  process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';
}

const db = createTestDb();
const f = createFactories(db);

type Svc = typeof import('@/features/forum/service');
type Mod = typeof import('@/features/forum/moderation');
type Srch = typeof import('@/features/forum/search');
let svc: Svc;
let mod: Mod;
let srch: Srch;

type TestUser = Awaited<ReturnType<typeof f.user>>;
const actorOf = (user: TestUser, universityId: string) => ({
  id: user.id,
  userId: user.id,
  universityId,
  role: user.role,
  displayName: user.name,
});

let campus: Awaited<ReturnType<typeof f.campus>>;
let category: Awaited<ReturnType<typeof f.category>>;
let uid: string;

beforeAll(async () => {
  svc = await import('@/features/forum/service');
  mod = await import('@/features/forum/moderation');
  srch = await import('@/features/forum/search');
  campus = await f.campus();
  uid = campus.university.id;
  category = await f.category({ universityId: uid, slug: `genel-${f.run}` });
});

afterAll(async () => {
  try {
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

const as = (user: TestUser) => actorOf(user, uid);
const code = async (promise: Promise<unknown>) => promise.then(() => 'ok', (e: { code?: string; status?: number }) => `${e.code}:${e.status}`);

describe('forum service', () => {
  it('isolates campuses and anonymous-equivalent actors cannot read foreign content', async () => {
    const other = await f.campus();
    const foreignCategory = await f.category({ universityId: other.university.id });
    const foreignTopic = await f.topic({ universityId: other.university.id, categoryId: foreignCategory.id, authorId: other.member.id });
    expect(await code(svc.getTopic(as(campus.member), foreignTopic.id))).toBe('NOT_FOUND:404');
    expect(await code(svc.createPost(as(campus.member), foreignTopic.id, { body: 'merhaba' }))).toBe('NOT_FOUND:404');
    expect(await code(svc.createTopic(as(campus.member), { categoryId: foreignCategory.id, title: 'Başlık deneme', body: 'Yeterince uzun gövde metni.' }))).toBe('NOT_FOUND:404');
    const list = await svc.listTopics(as(campus.member), { limit: 50 });
    expect(list.items.some((item) => item.id === foreignTopic.id)).toBe(false);
  });

  it('creates, lists with cursors and keeps XSS text literal', async () => {
    const author = await f.user({ universityId: uid });
    const cat = await f.category({ universityId: uid });
    const evil = '<script>alert(1)</script> ve düz metin';
    const topic = await svc.createTopic(as(author), { categoryId: cat.id, title: 'XSS deneme başlığı', body: evil });
    expect(topic.body).toBe(evil);
    await approveTopicForTest(db, topic.id);
    for (let i = 0; i < 3; i += 1) {
      await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: `Sıralama ${i} konusu` });
    }
    const first = await svc.listTopics(as(campus.member), { category: cat.slug, limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = await svc.listTopics(as(campus.member), { category: cat.slug, limit: 2, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(2);
    const ids = new Set([...first.items, ...second.items].map((item) => item.id));
    expect(ids.size).toBe(4);
    expect(await code(svc.listTopics(as(campus.member), { cursor: 'abc' }))).toBe('INVALID_CURSOR:400');
    const newest = await svc.listTopics(as(campus.member), { category: cat.slug, sort: 'new', limit: 50 });
    expect(newest.items).toHaveLength(4);
  });

  it('edit window: inside ok, after 15 minutes 409; other users 403; delete is soft', async () => {
    const author = await f.user({ universityId: uid });
    const old = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id, createdAt: new Date(Date.now() - 16 * 60_000) });
    expect(await code(svc.updateTopic(as(author), old.id, { title: 'Yeni başlık metni' }))).toBe('EDIT_WINDOW_CLOSED:409');
    const fresh = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id });
    // Minor body edit on an APPROVED topic applies directly within the edit window.
    const minorEdited = await svc.updateTopic(as(author), fresh.id, { body: 'Bu bir test konusunun metnidir!' });
    expect(minorEdited.body).toBe('Bu bir test konusunun metnidir!');
    expect(minorEdited.edited).toBe(true);
    // Significant edit (changing title) keeps live title intact and queues a pendingEdit for moderation.
    const significantEdited = await svc.updateTopic(as(author), fresh.id, { title: 'Güncel başlık metni' });
    expect(significantEdited.title).toBe(fresh.title);
    expect(significantEdited.pendingEdit).toMatchObject({ title: 'Güncel başlık metni' });
    expect(await code(svc.updateTopic(as(campus.other), fresh.id, { title: 'Başkası düzenliyor' }))).toBe('FORBIDDEN:403');

    const post = await f.post({ topicId: fresh.id, authorId: author.id });
    expect(await code(svc.deletePost(as(campus.other), post.id))).toBe('FORBIDDEN:403');
    expect(await svc.deletePost(as(author), post.id)).toEqual({ id: post.id, status: 'DELETED' });
    const row = await db.forumPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.status).toBe('DELETED');
    const page = await svc.listPosts(as(campus.other), fresh.id);
    expect(page.items[0]).toMatchObject({ state: 'DELETED', body: null, author: null });
    expect(await svc.deleteTopic(as(author), fresh.id)).toEqual({ id: fresh.id, status: 'DELETED' });
    expect((await svc.getTopic(as(campus.other), fresh.id)).body).toBeNull();
  });

  it('locked topics reject member replies (409) but accept moderator replies; hidden shows placeholders', async () => {
    const author = await f.user({ universityId: uid });
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id });
    await mod.lockTopic(as(campus.moderator), topic.id, { reason: 'Kilitleme gerekçesi yeterli.' });
    const replier = await f.user({ universityId: uid });
    expect(await code(svc.createPost(as(replier), topic.id, { body: 'Yanıt' }))).toBe('TOPIC_LOCKED:409');
    const modReply = await svc.createPost(as(campus.moderator), topic.id, { body: 'Moderatör yanıtı' });
    expect(modReply.body).toBe('Moderatör yanıtı');
    await mod.unlockTopic(as(campus.moderator), topic.id, { reason: 'Kilit açma gerekçesi yeterli.' });
    await mod.hideTopic(as(campus.moderator), topic.id, { reason: 'Gizleme gerekçesi yeterli.' });
    const asMember = await svc.getTopic(as(campus.member), topic.id);
    expect(asMember).toMatchObject({ state: 'HIDDEN', title: null, body: null });
    expect(await code(svc.listPosts(as(campus.member), topic.id))).toBe('NOT_FOUND:404');
    const asMod = await svc.getTopic(as(campus.moderator), topic.id);
    expect(asMod).toMatchObject({ state: 'HIDDEN' });
    expect(asMod.body).not.toBeNull();
    const listed = await svc.listTopics(as(campus.member), { category: category.slug, limit: 50 });
    expect(listed.items.some((item) => item.id === topic.id)).toBe(false);
    expect(await code(mod.hideTopic(as(campus.moderator), topic.id, { reason: 'Tekrar gizleme denemesi.' }))).toBe('INVALID_TRANSITION:409');
  });

  it('rate limits: topics 5/hour and reply interval answer 429', async () => {
    const spammer = await f.user({ universityId: uid });
    for (let i = 0; i < 5; i += 1) {
      await svc.createTopic(as(spammer), { categoryId: category.id, title: `Hız sınırı konusu ${i}`, body: 'Yeterince uzun gövde metni.' });
    }
    expect(await code(svc.createTopic(as(spammer), { categoryId: category.id, title: 'Altıncı konu', body: 'Yeterince uzun gövde metni.' }))).toBe('RATE_LIMITED:429');
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: campus.member.id });
    const replier = await f.user({ universityId: uid });
    await svc.createPost(as(replier), topic.id, { body: 'Birinci' });
    expect(await code(svc.createPost(as(replier), topic.id, { body: 'İkinci hemen' }))).toBe('RATE_LIMITED:429');
  });

  it('keeps postCount equal to the number of replies under concurrency', async () => {
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: campus.member.id });
    const users = await Promise.all(Array.from({ length: 8 }, () => f.user({ universityId: uid })));
    const results = await Promise.all(users.map((user, i) => svc.createPost(as(user), topic.id, { body: `Eşzamanlı yanıt ${i}` })));
    expect(results).toHaveLength(8);
    const [row, count] = await Promise.all([
      db.forumTopic.findUniqueOrThrow({ where: { id: topic.id } }),
      db.forumPost.count({ where: { topicId: topic.id } }),
    ]);
    expect(row.postCount).toBe(8);
    expect(count).toBe(8);
  });

  it('notifies the topic owner (FORUM + event), never the replier, and follows aggregation and blocks', async () => {
    const owner = await f.user({ universityId: uid });
    const replier = await f.user({ universityId: uid });
    const follower = await f.user({ universityId: uid });
    const blocker = await f.user({ universityId: uid });
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: owner.id, title: 'Bildirim konusu' });
    await svc.setFollow(as(follower), topic.id, true);
    await svc.setFollow(as(blocker), topic.id, true);
    await db.block.create({ data: { blockerId: blocker.id, blockedId: replier.id } });

    const reply = await svc.createPost(as(replier), topic.id, { body: 'Bildirim için yanıt metni' });
    const notes = await db.notification.findMany({ where: { userId: { in: [owner.id, replier.id, follower.id, blocker.id] } } });
    expect(notes.filter((n) => n.userId === owner.id)).toHaveLength(1);
    expect(notes.find((n) => n.userId === owner.id)).toMatchObject({ type: 'FORUM', href: `/forum/konu/${topic.id}#yanit-${reply.id}` });
    expect(notes.filter((n) => n.userId === follower.id)).toHaveLength(1);
    expect(notes.some((n) => n.userId === replier.id)).toBe(false);
    expect(notes.some((n) => n.userId === blocker.id)).toBe(false);
    const events = await db.userEvent.findMany({ where: { userId: owner.id, type: 'notification.created' } });
    expect(events).toHaveLength(1);

    const second = await f.user({ universityId: uid });
    await svc.createPost(as(second), topic.id, { body: 'Aynı konuya ikinci yanıt' });
    expect(await db.notification.count({ where: { userId: follower.id } })).toBe(1); // aggregated
    expect(await db.notification.count({ where: { userId: owner.id } })).toBe(2);

    const self = await svc.createPost(as(owner), topic.id, { body: 'Kendi konuma yanıt' });
    expect(self.id).toBeTruthy();
    expect(await db.notification.count({ where: { userId: owner.id } })).toBe(2);
  });

  it('hides content of blocked users from the blocker only', async () => {
    const blocker = await f.user({ universityId: uid });
    const annoying = await f.user({ universityId: uid });
    const cat = await f.category({ universityId: uid });
    const topic = await f.topic({ universityId: uid, categoryId: cat.id, authorId: annoying.id, title: 'Engellenen kullanıcının konusu' });
    const own = await f.topic({ universityId: uid, categoryId: cat.id, authorId: blocker.id });
    const post = await f.post({ topicId: own.id, authorId: annoying.id, body: 'engellenen yanıt' });
    await db.block.create({ data: { blockerId: blocker.id, blockedId: annoying.id } });

    const blockerList = await svc.listTopics(as(blocker), { category: cat.slug });
    expect(blockerList.items.map((i) => i.id)).toEqual([own.id]);
    expect(await svc.getTopic(as(blocker), topic.id)).toMatchObject({ state: 'BLOCKED', title: null, body: null, author: null });
    const posts = await svc.listPosts(as(blocker), own.id);
    expect(posts.items.find((p) => p.id === post.id)).toMatchObject({ state: 'BLOCKED', body: null });
    // unaffected for everyone else, including the blocked user
    expect((await svc.listTopics(as(annoying), { category: cat.slug })).items).toHaveLength(2);
    expect((await svc.getTopic(as(campus.other), topic.id)).state).toBe('VISIBLE');
    const found = await srch.searchForum(as(blocker), { q: 'engellenen' });
    expect(found.items).toHaveLength(0);
  });

  it('searches Turkish text case and diacritic insensitively and never returns hidden content', async () => {
    const author = await f.user({ universityId: uid });
    const word = `Çalışma${f.run.replace(/-/g, '')}`;
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id, title: `${word} grubu aranıyor`, body: 'Ders için ışık hızında çalışalım.' });
    await f.post({ topicId: topic.id, authorId: author.id, body: `Yanıtta ${word} geçiyor` });
    const folded = word.replace('Ç', 'c').replace('ş', 's').replace('ı', 'i').toLowerCase();
    const result = await srch.searchForum(as(campus.member), { q: folded.toUpperCase() });
    expect(result.items.map((r) => r.kind).sort()).toEqual(['post', 'topic']);
    expect(result.items.every((r) => r.snippet.length > 0)).toBe(true);
    const bodyHit = await srch.searchForum(as(campus.member), { q: 'isik hizinda' });
    expect(bodyHit.items.some((r) => r.topicId === topic.id)).toBe(true);
    expect(await code(srch.searchForum(as(campus.member), { q: 'a' }))).toMatch(/^(VALIDATION_ERROR:400|undefined:undefined)$/);
    await mod.hideTopic(as(campus.moderator), topic.id, { reason: 'Arama için gizleme gerekçesi.' });
    expect((await srch.searchForum(as(campus.member), { q: folded })).items).toHaveLength(0);
    const other = await f.campus();
    expect((await srch.searchForum(actorOf(other.member, other.university.id), { q: folded })).items).toHaveLength(0);
  });
});

describe('forum moderation', () => {
  it('requires the role, writes audit rows, notifies the author and records report actions', async () => {
    const author = await f.user({ universityId: uid });
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id });
    const post = await f.post({ topicId: topic.id, authorId: author.id });
    expect(await code(mod.hideTopic(as(campus.member), topic.id, { reason: 'Yetkisiz kullanıcı deniyor.' }))).toBe('FORBIDDEN:403');
    expect(await code(mod.hidePost(as(campus.moderator), post.id, { reason: 'kısa' }))).toBe('undefined:undefined'); // ZodError -> 400 via errorResponse

    const report = await f.report({ universityId: uid, reporterId: campus.other.id, postId: post.id });
    await mod.hidePost(as(campus.moderator), post.id, { reason: 'Kurallara aykırı içerik.' }, { reportId: report.id });
    expect(await mod.restorePost(as(campus.moderator), post.id, { reason: 'Hatalı gizleme geri alındı.' })).toEqual({ id: post.id, status: 'VISIBLE' });
    expect(await mod.pinTopic(as(campus.moderator), topic.id, { pinned: true, reason: 'Duyuru için sabitlendi.' })).toMatchObject({ id: topic.id });
    expect(await code(mod.pinTopic(as(campus.moderator), topic.id, { pinned: true, reason: 'Tekrar sabitleme denemesi.' }))).toBe('INVALID_TRANSITION:409');

    const audit = await db.auditLog.findMany({ where: { targetId: { in: [topic.id, post.id] } }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['HIDE_POST', 'RESTORE_CONTENT', 'PIN_TOPIC']);
    expect(audit[0]).toMatchObject({ actorId: campus.moderator.id, universityId: uid, targetType: 'FORUM_POST' });
    expect(await db.moderationAction.count({ where: { reportId: report.id, action: 'HIDE_POST' } })).toBe(1);
    const systemNotes = await db.notification.findMany({ where: { userId: author.id, type: 'SYSTEM' } });
    expect(systemNotes).toHaveLength(2);

    const foreign = await f.campus();
    expect(await code(mod.hideTopic(actorOf(foreign.moderator, foreign.university.id), topic.id, { reason: 'Başka kampüs deniyor.' }))).toBe('NOT_FOUND:404');
  });

  it('category management is ADMIN-only and audited; reserved and duplicate slugs are rejected', async () => {
    const slug = `ders-${f.run}`;
    const input = { action: 'create', slug, name: 'Dersler', description: 'Açıklama', sortOrder: 5, reason: 'Yeni kategori açılıyor.' } as const;
    expect(await code(mod.manageCategory(as(campus.moderator), input))).toBe('FORBIDDEN:403');
    const created = await mod.manageCategory(as(campus.admin), input);
    expect(created.status).toBe('ACTIVE');
    expect(await code(mod.manageCategory(as(campus.admin), input))).toBe('SLUG_TAKEN:409');
    expect(await code(mod.manageCategory(as(campus.admin), { ...input, slug: 'konu' }))).toBe('SLUG_RESERVED:409');
    expect((await mod.manageCategory(as(campus.admin), { action: 'archive', id: created.id, reason: 'Kategori arşivleniyor.' })).status).toBe('ARCHIVED');
    expect(await code(svc.createTopic(as(campus.member), { categoryId: created.id, title: 'Arşivde konu', body: 'Yeterince uzun gövde metni.' }))).toBe('CATEGORY_ARCHIVED:409');
    expect((await svc.listCategories(as(campus.member))).items.some((c) => c.id === created.id)).toBe(false);
    expect(await db.auditLog.count({ where: { targetId: created.id, action: 'MANAGE_CATEGORY' } })).toBe(2);
  });
});
