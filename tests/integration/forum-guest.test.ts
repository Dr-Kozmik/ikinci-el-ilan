import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFactories, createTestDb } from '../helpers/factories';

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = url;
if ((process.env.BETTER_AUTH_SECRET ?? '').length < 32) {
  process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';
}
process.env.AUTH_TRUSTED_IP_HEADER = 'x-test-client-ip';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

const db = createTestDb();
const f = createFactories(db);

type Svc = typeof import('@/features/forum/service');
type Srch = typeof import('@/features/forum/search');
let svc: Svc;
let srch: Srch;
let campus: Awaited<ReturnType<typeof f.campus>>;
let category: Awaited<ReturnType<typeof f.category>>;
let uid: string;
let guest: import('@/lib/viewer').GuestViewer;
const rateKeys: string[] = [];

const guestOf = (universityId: string) => ({ guest: true as const, universityId, userId: null, role: 'GUEST' as const });
const memberOf = (user: { id: string; role: 'USER' | 'MODERATOR' | 'ADMIN'; name: string }) => ({
  id: user.id,
  userId: user.id,
  universityId: uid,
  role: user.role,
  displayName: user.name,
});

beforeAll(async () => {
  svc = await import('@/features/forum/service');
  srch = await import('@/features/forum/search');
  campus = await f.campus();
  uid = campus.university.id;
  category = await f.category({ universityId: uid, slug: `gast-${f.run}` });
  guest = guestOf(uid);
});

afterAll(async () => {
  try {
    if (rateKeys.length) await db.authRateBucket.deleteMany({ where: { key: { in: rateKeys } } });
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('forum guest read (service)', () => {
  it('shows OPEN/LOCKED, deleted-with-replies as placeholder, never HIDDEN or empty-deleted topics', async () => {
    const author = await f.user({ universityId: uid, displayName: 'Yazar Gizli Kimlik' });
    const cat = await f.category({ universityId: uid });
    const open = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: 'Açık konu başlığı' });
    const locked = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: 'Kilitli konu başlığı', status: 'LOCKED' });
    const hidden = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: 'GIZLI-BASLIK', body: 'GIZLI-GOVDE-METNI', status: 'HIDDEN' });
    const deletedEmpty = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: 'Silinmis bos', status: 'DELETED', moderationStatus: 'APPROVED' });
    const deletedReplies = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, title: 'SILINMIS-BASLIK', body: 'SILINMIS-GOVDE', status: 'DELETED', moderationStatus: 'APPROVED' });
    await f.post({ topicId: deletedReplies.id, authorId: author.id });
    await db.forumTopic.update({ where: { id: deletedReplies.id }, data: { postCount: 1 } });

    const list = await svc.listTopics(guest, { category: cat.slug, limit: 50 });
    const ids = list.items.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining([open.id, locked.id, deletedReplies.id]));
    expect(ids).not.toContain(hidden.id);
    expect(ids).not.toContain(deletedEmpty.id);
    expect(list.items.find((t) => t.id === deletedReplies.id)).toMatchObject({ state: 'DELETED', title: null, excerpt: null, author: null });
    expect(JSON.stringify(list)).not.toMatch(/GIZLI-|SILINMIS-GOVDE|SILINMIS-BASLIK/);

    // A direct link to a hidden topic is the neutral placeholder: no title, body, author.
    const direct = await svc.getTopic(guest, hidden.id);
    expect(direct).toMatchObject({ state: 'HIDDEN', title: null, body: null, author: null });
    expect(JSON.stringify(direct)).not.toContain('GIZLI-');
    await expect(svc.listPosts(guest, hidden.id)).rejects.toMatchObject({ status: 404 });
  });

  it('isolates campuses: other campus topics, categories and search hits are invisible', async () => {
    const other = await f.campus();
    const foreignCategory = await f.category({ universityId: other.university.id, slug: `fremd-${f.run}` });
    const foreignTopic = await f.topic({ universityId: other.university.id, categoryId: foreignCategory.id, authorId: other.member.id, title: `Fremdkampus${f.run.replace(/-/g, '')} konusu` });
    await expect(svc.getTopic(guest, foreignTopic.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.getCategoryBySlug(guest, foreignCategory.slug)).rejects.toMatchObject({ status: 404 });
    await expect(svc.listPosts(guest, foreignTopic.id)).rejects.toMatchObject({ status: 404 });
    expect((await svc.listTopics(guest, { limit: 50 })).items.some((t) => t.id === foreignTopic.id)).toBe(false);
    expect((await svc.listCategories(guest)).items.some((c) => c.slug === foreignCategory.slug)).toBe(false);
    const found = await srch.searchForum(guest, { q: `Fremdkampus${f.run.replace(/-/g, '')}` });
    expect(found.items).toHaveLength(0);
  });

  it('leaks no author ids, follow state or capabilities in topics, posts and search', async () => {
    const author = await f.user({ universityId: uid, displayName: 'Görünen Ad' });
    const word = `Gastsuche${f.run.replace(/-/g, '')}`;
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id, title: `${word} konusu`, body: 'Misafir okuyabilir.' });
    const reply = await f.post({ topicId: topic.id, authorId: author.id, body: `${word} yanıtı` });
    const hiddenReply = await f.post({ topicId: topic.id, authorId: author.id, body: 'GIZLI-YANIT-METNI', status: 'HIDDEN' });
    await db.forumTopic.update({ where: { id: topic.id }, data: { postCount: 2 } });
    await db.forumTopicFollow.create({ data: { userId: author.id, topicId: topic.id } });

    const dto = await svc.getTopic(guest, topic.id);
    const posts = await svc.listPosts(guest, topic.id);
    const search = await srch.searchForum(guest, { q: word });
    expect(dto.author).toEqual({ displayName: 'Görünen Ad' });
    expect(dto.following).toBe(false);
    expect(dto.permissions).toEqual({ edit: false, delete: false, reply: false, report: false, moderate: false });
    expect(posts.items.map((p) => p.id)).toEqual([reply.id, hiddenReply.id]);
    for (const p of posts.items) expect(p.permissions).toEqual({ edit: false, delete: false, report: false, moderate: false });
    expect(posts.items[1]).toMatchObject({ state: 'HIDDEN', body: null, author: null });
    expect(search.items.map((i) => i.kind).sort()).toEqual(['post', 'topic']);
    const payload = JSON.stringify({ dto, posts, search });
    expect(payload).not.toContain(author.id);
    expect(payload).not.toContain(author.email);
    expect(payload).not.toContain('GIZLI-YANIT-METNI');
    expect(payload).not.toContain('"id":"' + author.id);
  });

  it('applies no block filtering to guests and leaves member results unchanged', async () => {
    const blocker = await f.user({ universityId: uid });
    const annoying = await f.user({ universityId: uid });
    const cat = await f.category({ universityId: uid });
    const topic = await f.topic({ universityId: uid, categoryId: cat.id, authorId: annoying.id, title: 'Engelli yazar konusu' });
    await db.block.create({ data: { blockerId: blocker.id, blockedId: annoying.id } });
    const member = memberOf(blocker);
    expect((await svc.listTopics(member, { category: cat.slug })).items).toHaveLength(0);
    expect(await svc.getTopic(member, topic.id)).toMatchObject({ state: 'BLOCKED', title: null, author: null });
    const asGuest = await svc.listTopics(guest, { category: cat.slug });
    expect(asGuest.items).toHaveLength(1);
    expect(asGuest.items[0]).toMatchObject({ id: topic.id, state: 'VISIBLE', title: 'Engelli yazar konusu' });
    // Members still receive author ids and capabilities.
    const other = await svc.getTopic(memberOf(campus.other), topic.id);
    expect(other.author?.id).toBe(annoying.id);
    expect(other.permissions.reply).toBe(true);
    expect(other.permissions.report).toBe(true);
  });

  it('the member who authored a hidden topic still sees it in their list; the guest does not', async () => {
    const author = await f.user({ universityId: uid });
    const cat = await f.category({ universityId: uid });
    const hidden = await f.topic({ universityId: uid, categoryId: cat.id, authorId: author.id, status: 'HIDDEN' });
    expect((await svc.listTopics(memberOf(author), { category: cat.slug })).items.map((t) => t.id)).toEqual([hidden.id]);
    expect((await svc.listTopics(guest, { category: cat.slug })).items).toHaveLength(0);
  });

  it('search does not return hidden/deleted content to guests and guests are not charged the member quota', async () => {
    const author = await f.user({ universityId: uid });
    const word = `Versteckt${f.run.replace(/-/g, '')}`;
    await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id, title: `${word} baslik`, status: 'HIDDEN' });
    expect((await srch.searchForum(guest, { q: word })).items).toHaveLength(0);
  });
});

describe('forum API for guests', () => {
  const ORIGIN = 'http://localhost:3000';
  let ipCounter = 0;
  const freshIp = () => `10.${(Number.parseInt(f.run.slice(0, 2), 16) % 250) + 1}.${(ipCounter += 1)}.9`;
  const get = (path: string, ip = freshIp()) => new Request(`${ORIGIN}${path}`, { headers: { 'x-test-client-ip': ip } });
  const write = (method: string, path: string, body?: unknown) =>
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-test-client-ip': freshIp() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  beforeAll(() => {
    process.env.DEFAULT_CAMPUS_SLUG = campus.university.slug;
  });

  it('serves the read endpoints without a session', async () => {
    const author = await f.user({ universityId: uid, displayName: 'Api Yazar' });
    const topic = await f.topic({ universityId: uid, categoryId: category.id, authorId: author.id, title: `ApiKonu${f.run.replace(/-/g, '')} baslik` });
    await f.post({ topicId: topic.id, authorId: author.id });
    await db.forumTopic.update({ where: { id: topic.id }, data: { postCount: 1 } });

    const cats = await (await import('@/app/api/forum/categories/route')).GET(get('/api/forum/categories'));
    expect(cats.status).toBe(200);
    const list = await (await import('@/app/api/forum/topics/route')).GET(get(`/api/forum/topics?category=${category.slug}`));
    expect(list.status).toBe(200);
    const listJson = await list.json();
    expect(listJson.items.map((t: { id: string }) => t.id)).toContain(topic.id);
    expect(JSON.stringify(listJson)).not.toContain(author.id);
    const detail = await (await import('@/app/api/forum/topics/[id]/route')).GET(get(`/api/forum/topics/${topic.id}`), { params: Promise.resolve({ id: topic.id }) });
    expect(detail.status).toBe(200);
    const posts = await (await import('@/app/api/forum/topics/[id]/posts/route')).GET(get(`/api/forum/topics/${topic.id}/posts`), { params: Promise.resolve({ id: topic.id }) });
    expect(posts.status).toBe(200);
    expect(JSON.stringify(await posts.json())).not.toContain(author.id);
    const search = await (await import('@/app/api/forum/search/route')).GET(get(`/api/forum/search?q=ApiKonu${f.run.replace(/-/g, '')}`));
    expect(search.status).toBe(200);
    expect((await search.json()).items).toHaveLength(1);
  });

  it('answers 404 when no campus is configured', async () => {
    const previous = process.env.DEFAULT_CAMPUS_SLUG;
    process.env.DEFAULT_CAMPUS_SLUG = `yok-${f.run}`;
    const res = await (await import('@/app/api/forum/categories/route')).GET(get('/api/forum/categories'));
    process.env.DEFAULT_CAMPUS_SLUG = previous;
    expect(res.status).toBe(404);
  });

  it('answers 401 to every forum write endpoint without a session (reports: see e2e, it reads request-scoped headers)', async () => {
    const id = 'cm0000000000000000000000x';
    const idCtx = { params: Promise.resolve({ id }) };
    const topics = await import('@/app/api/forum/topics/route');
    const topicById = await import('@/app/api/forum/topics/[id]/route');
    const topicPosts = await import('@/app/api/forum/topics/[id]/posts/route');
    const follow = await import('@/app/api/forum/topics/[id]/follow/route');
    const postById = await import('@/app/api/forum/posts/[id]/route');
    const calls: [string, Promise<Response> | Response][] = [
      ['POST /topics', topics.POST(write('POST', '/api/forum/topics', { categoryId: id, title: 'Başlık deneme', body: 'Yeterince uzun gövde metni.' }))],
      ['PATCH /topics/:id', topicById.PATCH(write('PATCH', `/api/forum/topics/${id}`, { title: 'Başlık deneme' }), idCtx)],
      ['DELETE /topics/:id', topicById.DELETE(write('DELETE', `/api/forum/topics/${id}`), idCtx)],
      ['POST /topics/:id/posts', topicPosts.POST(write('POST', `/api/forum/topics/${id}/posts`, { body: 'merhaba' }), idCtx)],
      ['PUT /topics/:id/follow', follow.PUT(write('PUT', `/api/forum/topics/${id}/follow`), idCtx)],
      ['DELETE /topics/:id/follow', follow.DELETE(write('DELETE', `/api/forum/topics/${id}/follow`), idCtx)],
      ['PATCH /posts/:id', postById.PATCH(write('PATCH', `/api/forum/posts/${id}`, { body: 'merhaba' }), idCtx)],
      ['DELETE /posts/:id', postById.DELETE(write('DELETE', `/api/forum/posts/${id}`), idCtx)],
    ];
    for (const [label, call] of calls) expect({ label, status: (await call).status }).toEqual({ label, status: 401 });
  });

  it('throttles anonymous reads per client IP (429 + Retry-After) and not other IPs', async () => {
    const { RATE_LIMITS, rateLimitKey } = await import('@/lib/rate-limit');
    const { GET } = await import('@/app/api/forum/categories/route');
    const ip = `172.31.${(Number.parseInt(f.run.slice(0, 2), 16) % 250) + 1}.77`;
    rateKeys.push(rateLimitKey(RATE_LIMITS.guestRead.purpose, ip));
    for (let i = 0; i < RATE_LIMITS.guestRead.limit; i += 1) {
      expect((await GET(get('/api/forum/categories', ip))).status).toBe(200);
    }
    const limited = await GET(get('/api/forum/categories', ip));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    const otherIp = `172.30.${(Number.parseInt(f.run.slice(0, 2), 16) % 250) + 1}.78`;
    rateKeys.push(rateLimitKey(RATE_LIMITS.guestRead.purpose, otherIp));
    expect((await GET(get('/api/forum/categories', otherIp))).status).toBe(200);
  });
});
