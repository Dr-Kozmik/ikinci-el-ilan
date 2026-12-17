import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createSessionCookie } from '../helpers/admin-session';
import { approveTopicForTest, createFactories, createTestDb } from '../helpers/factories';

// Env must be in place before the app modules (db, auth) are imported, hence the dynamic imports below.
const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.DATABASE_URL = process.env.INTEGRATION_DATABASE_URL;

let currentHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: async () => currentHeaders }));

const db = createTestDb();
const f = createFactories(db);
const ORIGIN = 'http://localhost:3000';
const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';

type Actor = import('@/lib/permissions').Actor;
type Svc = typeof import('@/features/forum/service');
type Mod = typeof import('@/features/forum/moderation');
let svc: Svc;
let mod: Mod;
let universityId: string;
let foreignUniversityId: string;

const code = async (promise: Promise<unknown>) =>
  promise.then(() => 'ok', (e: { code?: string; status?: number }) => `${e.code}:${e.status}`);

async function member(uni = universityId, role: 'USER' | 'MODERATOR' | 'ADMIN' = 'USER') {
  const user = await f.user({ universityId: uni, role });
  const actor = { id: user.id, userId: user.id, universityId: uni, role, displayName: user.name } as Actor;
  return { user, actor };
}

async function post(route: string, cookie: string | null, body: unknown) {
  const handler = (await import(`@/app/api/${route}/route`)) as { POST: (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response> };
  currentHeaders = new Headers({ ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' });
  const response = await handler.POST(new Request(`${ORIGIN}/api/${route}`, { method: 'POST', headers: currentHeaders, body: JSON.stringify(body) }), { params: Promise.resolve({}) });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

async function get(route: string, cookie: string | null) {
  const handler = (await import(`@/app/api/${route}/route`)) as { GET: (r: Request) => Promise<Response> };
  currentHeaders = new Headers(cookie ? { cookie } : {});
  const response = await handler.GET(new Request(`${ORIGIN}/api/${route}`, { headers: currentHeaders }));
  return { status: response.status, json: (await response.json()) as { items?: { slug: string; name: string }[] } };
}

beforeAll(async () => {
  svc = await import('@/features/forum/service');
  mod = await import('@/features/forum/moderation');
  const campus = await f.university();
  universityId = campus.id;
  process.env.DEFAULT_CAMPUS_SLUG = campus.slug;
  foreignUniversityId = (await f.university()).id;
  // getVerifiedIdentity resolves the campus through its e-mail domain row (one campus per domain).
  await db.universityDomain.create({ data: { universityId, domain: CAMPUS_DOMAIN } });
});

afterAll(async () => {
  try {
    await db.universityDomain.deleteMany({ where: { universityId } });
    await db.session.deleteMany({ where: { user: { email: { contains: f.run } } } });
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('member category creation (service)', () => {
  it('creates an ACTIVE category with a generated slug, appended at the end, and audits the creator', async () => {
    const { user, actor } = await member();
    await f.category({ universityId, slug: `ilk-${f.run}`, sortOrder: 7 });
    const created = await svc.createCategory(actor, { name: '  Öğrenci   Kulüpleri ', description: 'Kulüp duyuruları ve sorular' });
    expect(created).toMatchObject({
      name: 'Öğrenci Kulüpleri',
      slug: 'ogrenci-kulupleri',
      description: 'Kulüp duyuruları ve sorular',
      archived: false,
      topicCount: 0,
    });
    const row = await db.forumCategory.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.archivedAt).toBeNull();
    expect(row.sortOrder).toBe(8);
    const next = await svc.createCategory(actor, { name: 'Spor Salonu' });
    expect((await db.forumCategory.findUniqueOrThrow({ where: { id: next.id } })).sortOrder).toBe(9);

    const audit = await db.auditLog.findMany({ where: { targetId: created.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: 'CREATE_CATEGORY',
      actorId: user.id,
      universityId,
      targetType: 'FORUM_CATEGORY',
      meta: { slug: 'ogrenci-kulupleri', name: 'Öğrenci Kulüpleri' },
    });
  });

  it('is visible to guests and to other members, and members can open a topic in it', async () => {
    const author = await member();
    const reader = await member();
    const created = await svc.createCategory(author.actor, { name: 'Gönüllülük' });
    const guestList = await svc.listCategories({ guest: true, universityId, userId: null, role: 'GUEST' });
    expect(guestList.items.map((c) => c.slug)).toContain('gonulluluk');
    expect((await svc.listCategories(reader.actor)).items.map((c) => c.id)).toContain(created.id);
    const topic = await svc.createTopic(reader.actor, { categoryId: created.id, title: 'Gönüllü projeler', body: 'Hangi projelere katılabiliriz?' });
    expect(topic.category).toMatchObject({ slug: 'gonulluluk' });
  });

  it('rejects duplicates by folded name with a 409 that names the existing category', async () => {
    const { actor } = await member();
    await svc.createCategory(actor, { name: 'Ders Yardımı Grubu' });
    for (const name of ['ders yardimi grubu', 'DERS YARDIMI GRUBU', 'Ders  Yardımı   Grubu']) {
      const error = await svc.createCategory(actor, { name }).catch((e: { code: string; status: number; message: string }) => e);
      expect(error).toMatchObject({ code: 'CATEGORY_EXISTS', status: 409 });
      expect((error as { message: string }).message).toContain('Ders Yardımı Grubu');
    }
    // An admin-made category counts too, archived or not.
    const archived = await f.category({ universityId, slug: `arsiv-${f.run}`, name: 'Eski Kategori', archived: true });
    expect(await code(svc.createCategory(actor, { name: archived.name.toLowerCase() }))).toBe('CATEGORY_EXISTS:409');
  });

  it('does not use up the daily quota on duplicates or invalid input', async () => {
    const { actor } = await member();
    await svc.createCategory(actor, { name: 'Kota Kategorisi' });
    for (let i = 0; i < 5; i += 1) expect(await code(svc.createCategory(actor, { name: 'kota kategorisi' }))).toBe('CATEGORY_EXISTS:409');
    await expect(svc.createCategory(actor, { name: 'http://x.y' })).rejects.toMatchObject({ name: 'ZodError' });
    await svc.createCategory(actor, { name: 'Kota İkinci' });
    await svc.createCategory(actor, { name: 'Kota Üçüncü' });
  });

  it('adds a numeric suffix when the slug is taken and never uses a reserved slug', async () => {
    const { actor } = await member();
    await f.category({ universityId, slug: 'basketbol', name: 'Basketbol Salonu' });
    const second = await svc.createCategory(actor, { name: 'Basketbol' });
    expect(second.slug).toBe('basketbol-2');
    await f.category({ universityId, slug: 'voleybol', name: 'Voleybol Salonu' });
    await f.category({ universityId, slug: 'voleybol-2', name: 'Voleybol Salonu 2' });
    expect((await svc.createCategory(actor, { name: 'Voleybol' })).slug).toBe('voleybol-3');
    // Same fold, different name text => different slug base is not needed; reserved slugs get a suffix.
    const reserved = await member();
    const konu = await svc.createCategory(reserved.actor, { name: 'Konu' });
    expect(konu.slug).toBe('konu-2');
    const yeni = await svc.createCategory(reserved.actor, { name: 'Yeni' });
    expect(yeni.slug).toBe('yeni-2');
    expect(await db.forumCategory.count({ where: { universityId, slug: { in: ['konu', 'yeni', 'ara', 'kategori'] } } })).toBe(0);
  });

  it('answers 429 on the 4th creation within 24 hours and counts per user', async () => {
    const heavy = await member();
    for (const name of ['Birinci Kat', 'İkinci Kat', 'Üçüncü Kat']) await svc.createCategory(heavy.actor, { name });
    const error = await svc.createCategory(heavy.actor, { name: 'Dördüncü Kat' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect((error as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(80_000);
    expect(await db.forumCategory.count({ where: { universityId, name: 'Dördüncü Kat' } })).toBe(0);
    const light = await member();
    await expect(svc.createCategory(light.actor, { name: 'Dördüncü Kat' })).resolves.toMatchObject({ name: 'Dördüncü Kat' });
  });

  it('caps ACTIVE categories per campus at 60 (archived ones do not count)', async () => {
    const uni = (await f.university()).id;
    const { actor } = await member(uni);
    const archived = await f.category({ universityId: uni, slug: 'arsivli-bir', name: 'Arşivli Bir', archived: true });
    for (let i = 0; i < 60; i += 1) await f.category({ universityId: uni, slug: `kat-${i}`, name: `Sayı Kategori ${i}`, sortOrder: i });
    expect(await code(svc.createCategory(actor, { name: 'Altmış Birinci' }))).toBe('CATEGORY_LIMIT_REACHED:409');
    expect(await db.forumCategory.count({ where: { universityId: uni } })).toBe(61);
    // Archiving one frees a slot.
    const victim = await db.forumCategory.findFirstOrThrow({ where: { universityId: uni, slug: 'kat-0' } });
    const moderator = await member(uni, 'MODERATOR');
    await mod.manageCategory(moderator.actor, { action: 'archive', id: victim.id, reason: 'Yer açmak için arşivleniyor.' });
    await expect(svc.createCategory(actor, { name: 'Altmış Birinci' })).resolves.toMatchObject({ slug: 'altmis-birinci' });
    expect(archived.archivedAt).not.toBeNull();
  });

  it('isolates campuses: same name and slug in another campus, and no foreign visibility', async () => {
    const mine = await member();
    const foreign = await member(foreignUniversityId);
    const a = await svc.createCategory(mine.actor, { name: 'Kampüs İzolasyonu' });
    const b = await svc.createCategory(foreign.actor, { name: 'Kampüs İzolasyonu' });
    expect(b.slug).toBe(a.slug);
    expect(b.id).not.toBe(a.id);
    expect((await svc.listCategories(foreign.actor)).items.map((c) => c.id)).not.toContain(a.id);
    expect(await db.forumCategory.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ universityId: foreignUniversityId });
    expect(await code(svc.createTopic(foreign.actor, { categoryId: a.id, title: 'Yabancı kategori', body: 'Yeterince uzun gövde metni.' }))).toBe('NOT_FOUND:404');
    expect(await db.auditLog.findFirstOrThrow({ where: { targetId: b.id } })).toMatchObject({ universityId: foreignUniversityId });
  });

  it('creates exactly one category when the same name is submitted concurrently', async () => {
    const a = await member();
    const b = await member();
    const results = await Promise.allSettled([
      svc.createCategory(a.actor, { name: 'Yarış Durumu' }),
      svc.createCategory(b.actor, { name: 'yaris durumu' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.forumCategory.count({ where: { universityId, slug: { startsWith: 'yaris-durumu' } } })).toBe(1);
  });
});

describe('POST /api/forum/categories', () => {
  it('answers 401 to guests, 403 to members without a profile, 403 on a foreign origin, 201 with the DTO to members', async () => {
    const withProfile = await f.user({ universityId });
    await db.user.update({ where: { id: withProfile.id }, data: { email: `qa-${f.run}-cat-ok@${CAMPUS_DOMAIN}` } });
    const noProfile = await f.user({});
    await db.user.update({ where: { id: noProfile.id }, data: { email: `qa-${f.run}-cat-np@${CAMPUS_DOMAIN}` } });
    const cookie = await createSessionCookie(db, withProfile.id, SECRET);
    const noProfileCookie = await createSessionCookie(db, noProfile.id, SECRET);

    expect((await post('forum/categories', null, { name: 'Misafir Kategorisi' })).status).toBe(401);
    expect(await db.forumCategory.count({ where: { universityId, name: 'Misafir Kategorisi' } })).toBe(0);
    expect((await post('forum/categories', noProfileCookie, { name: 'Profilsiz Kategori' })).status).toBe(403);

    const handler = (await import('@/app/api/forum/categories/route')) as { POST: (r: Request) => Promise<Response> };
    currentHeaders = new Headers({ cookie, origin: 'https://evil.example', 'content-type': 'application/json' });
    const cross = await handler.POST(new Request(`${ORIGIN}/api/forum/categories`, { method: 'POST', headers: currentHeaders, body: JSON.stringify({ name: 'Çapraz İstek' }) }));
    expect(cross.status).toBe(403);

    const bad = await post('forum/categories', cookie, { name: 'www.ornek.com' });
    expect(bad.status).toBe(400);
    expect((await post('forum/categories', cookie, { name: 'Geçerli Ad', slug: 'konu' })).status).toBe(400);

    const ok = await post('forum/categories', cookie, { name: 'API Kategorisi', description: 'Açıklama' });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ slug: 'api-kategorisi', name: 'API Kategorisi', description: 'Açıklama', archived: false });

    const dup = await post('forum/categories', cookie, { name: 'api kategorisi' });
    expect(dup.status).toBe(409);
    expect(dup.json).toMatchObject({ code: 'CATEGORY_EXISTS' });

    // GET is unchanged and open to guests.
    const guestGet = await get('forum/categories', null);
    expect(guestGet.status).toBe(200);
    expect(guestGet.json.items?.map((c) => c.slug)).toContain('api-kategorisi');
  });
});

describe('moderating member-made categories', () => {
  it('moderators rename and archive/unarchive; members and foreign moderators cannot; admin create stays admin-only', async () => {
    const author = await member();
    const plain = await member();
    const moderator = await member(universityId, 'MODERATOR');
    const admin = await member(universityId, 'ADMIN');
    const created = await svc.createCategory(author.actor, { name: 'Moderasyon Denemesi' });

    expect(await code(mod.manageCategory(plain.actor, { action: 'archive', id: created.id, reason: 'Üye arşivleyemez.' }))).toBe('FORBIDDEN:403');
    expect(await code(mod.manageCategory(author.actor, { action: 'update', id: created.id, name: 'Yeni Ad Deneme', reason: 'Yazar yeniden adlandıramaz.' }))).toBe('FORBIDDEN:403');
    const foreignMod = await member(foreignUniversityId, 'MODERATOR');
    expect(await code(mod.manageCategory(foreignMod.actor, { action: 'archive', id: created.id, reason: 'Başka kampüs deniyor.' }))).toBe('NOT_FOUND:404');

    expect(await mod.manageCategory(moderator.actor, { action: 'update', id: created.id, name: 'Moderasyon Düzeltildi', reason: 'Ad düzeltmesi yapıldı.' })).toMatchObject({ status: 'ACTIVE' });
    expect((await mod.manageCategory(moderator.actor, { action: 'archive', id: created.id, reason: 'Uygunsuz kategori arşivlendi.' })).status).toBe('ARCHIVED');
    expect(await code(mod.manageCategory(moderator.actor, { action: 'archive', id: created.id, reason: 'İkinci arşivleme denemesi.' }))).toBe('INVALID_TRANSITION:409');
    expect((await mod.manageCategory(moderator.actor, { action: 'unarchive', id: created.id, reason: 'Yanlışlıkla arşivlenmişti.' })).status).toBe('ACTIVE');

    const createInput = { action: 'create', slug: `admin-${f.run}`, name: 'Yönetici Kategorisi', reason: 'Yönetici kategorisi ekleniyor.' } as const;
    expect(await code(mod.manageCategory(moderator.actor, createInput))).toBe('FORBIDDEN:403');
    expect((await mod.manageCategory(admin.actor, createInput)).status).toBe('ACTIVE');
    expect(await db.auditLog.count({ where: { targetId: created.id, action: 'MANAGE_CATEGORY', actorId: moderator.user.id } })).toBe(3);
  });

  it('archived categories reject new topics but keep their topics readable and listed by direct link', async () => {
    const author = await member();
    const moderator = await member(universityId, 'MODERATOR');
    const created = await svc.createCategory(author.actor, { name: 'Arşiv Okuma' });
    const topic = await svc.createTopic(author.actor, { categoryId: created.id, title: 'Arşivden önce açıldı', body: 'Bu konu arşivden sonra da okunabilmeli.' });
    await approveTopicForTest(db, topic.id);
    await mod.manageCategory(moderator.actor, { action: 'archive', id: created.id, reason: 'Arşiv davranışı denemesi.' });

    expect(await code(svc.createTopic(author.actor, { categoryId: created.id, title: 'Arşive yeni konu', body: 'Yeterince uzun gövde metni.' }))).toBe('CATEGORY_ARCHIVED:409');
    expect((await svc.listCategories(author.actor)).items.some((c) => c.id === created.id)).toBe(false);
    expect(await svc.getCategoryBySlug(author.actor, created.slug)).toMatchObject({ archived: true });
    expect((await svc.getTopic(author.actor, topic.id)).title).toBe('Arşivden önce açıldı');
    expect((await svc.listTopics(author.actor, { category: created.slug })).items.map((t) => t.id)).toContain(topic.id);
    expect(await svc.createPost(author.actor, topic.id, { body: 'Arşivdeki konuya yanıt.' })).toBeTruthy();
  });
});

describe('/api/admin/forum/categories role matrix', () => {
  it('moderators may list and archive; members cannot; create stays ADMIN-only', async () => {
    const moderator = await f.user({ universityId, role: 'MODERATOR' });
    const admin = await f.user({ universityId, role: 'ADMIN' });
    const plain = await f.user({ universityId });
    const cookies = {} as Record<string, string>;
    for (const [label, user] of [['mod', moderator], ['adm', admin], ['usr', plain]] as const) {
      await db.user.update({ where: { id: user.id }, data: { email: `qa-${f.run}-${label}@${CAMPUS_DOMAIN}` } });
      cookies[label] = await createSessionCookie(db, user.id, SECRET);
    }
    const target = await svc.createCategory((await member()).actor, { name: 'Matris Kategorisi' });

    expect((await get('admin/forum/categories', null)).status).toBe(401);
    expect((await get('admin/forum/categories', cookies.usr)).status).toBe(403);
    expect((await get('admin/forum/categories', cookies.mod)).status).toBe(200);
    expect((await get('admin/forum/categories', cookies.adm)).status).toBe(200);

    const archive = { action: 'archive', id: target.id, reason: 'Matris testi arşivi.' };
    expect((await post('admin/forum/categories', cookies.usr, archive)).status).toBe(403);
    expect((await post('admin/forum/categories', cookies.mod, archive)).status).toBe(200);
    const create = { action: 'create', slug: `matris-${f.run}`, name: 'Matris Yeni', reason: 'Yönetici ekliyor.' };
    expect((await post('admin/forum/categories', cookies.mod, create)).status).toBe(403);
    expect((await post('admin/forum/categories', cookies.adm, create)).status).toBe(200);
  });
});
