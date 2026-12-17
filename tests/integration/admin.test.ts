import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFactories, createTestDb } from '../helpers/factories';
import { createSessionCookie } from '../helpers/admin-session';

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
type Role = 'USER' | 'MODERATOR' | 'ADMIN';

let universityId: string;
let foreignUniversityId: string;
const people = {} as Record<'admin' | 'admin2' | 'moderator' | 'moderator2' | 'member' | 'other' | 'seller' | 'foreign', { id: string; cookie: string; actor: Actor }>;
let svc: {
  mod: typeof import('@/features/moderation/service');
  users: typeof import('@/features/admin/users');
  listings: typeof import('@/features/admin/listings');
  reports: typeof import('@/features/admin/reports');
  stats: typeof import('@/features/admin/stats');
  deletion: typeof import('@/features/admin/deletion');
  audit: typeof import('@/features/admin/audit');
  forum: typeof import('@/features/admin/forum');
};

async function person(role: Role, uni: string, label: string, domainEmail = true) {
  const user = await f.user({ role, universityId: uni, displayName: `T ${label}` });
  if (domainEmail) await db.user.update({ where: { id: user.id }, data: { email: `qa-${f.run}-${label}@${CAMPUS_DOMAIN}` } });
  const cookie = await createSessionCookie(db, user.id, SECRET);
  const actor = { id: user.id, userId: user.id, universityId: uni, role, displayName: `T ${label}` } as Actor;
  return { id: user.id, cookie, actor };
}

async function call(route: string, method: 'GET' | 'POST', cookie: string | null, opts: { path?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const mod = (await import(`@/app/api/${route}/route`)) as Record<string, (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>>;
  const headers = new Headers({ ...(cookie ? { cookie } : {}), ...(method === 'POST' ? { origin: ORIGIN, 'content-type': 'application/json' } : {}) });
  currentHeaders = headers;
  const request = new Request(`${ORIGIN}/api/${route}${opts.path ?? ''}`, { method, headers, body: method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined });
  const response = await mod[method](request, { params: Promise.resolve(opts.params ?? {}) });
  return response.status;
}

beforeAll(async () => {
  universityId = (await f.university()).id;
  foreignUniversityId = (await f.university()).id;
  // getVerifiedIdentity resolves the campus through its e-mail domain row.
  await db.universityDomain.create({ data: { universityId, domain: CAMPUS_DOMAIN } });
  people.admin = await person('ADMIN', universityId, 'admin');
  people.admin2 = await person('ADMIN', universityId, 'admin2');
  people.moderator = await person('MODERATOR', universityId, 'mod');
  people.moderator2 = await person('MODERATOR', universityId, 'mod2');
  people.member = await person('USER', universityId, 'member');
  people.other = await person('USER', universityId, 'other');
  people.seller = await person('USER', universityId, 'seller');
  people.foreign = await person('USER', foreignUniversityId, 'foreign', false);
  svc = {
    mod: await import('@/features/moderation/service'),
    users: await import('@/features/admin/users'),
    listings: await import('@/features/admin/listings'),
    reports: await import('@/features/admin/reports'),
    stats: await import('@/features/admin/stats'),
    deletion: await import('@/features/admin/deletion'),
    audit: await import('@/features/admin/audit'),
    forum: await import('@/features/admin/forum'),
  };
});

afterAll(async () => {
  try {
    await db.universityDomain.deleteMany({ where: { universityId } });
    await db.session.deleteMany({ where: { userId: { in: Object.values(people).map((p) => p.id) } } });
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

const rejects = (promise: Promise<unknown>, status: number, code?: string) =>
  expect(promise).rejects.toMatchObject({ status, ...(code ? { code } : {}) });

describe('authorization matrix on /api/admin/**', () => {
  const moderatorGets = ['admin/stats', 'admin/reports', 'admin/users', 'admin/listings', 'admin/audit', 'admin/forum/topics', 'admin/forum/categories', 'admin/moderation/queue', 'moderation/reports'];
  const adminGets = ['admin/deletion-requests'];

  it.each(moderatorGets)('GET %s: anonymous 401, member 403, moderator 200, admin 200', async (route) => {
    expect(await call(route, 'GET', null)).toBe(401);
    expect(await call(route, 'GET', people.member.cookie)).toBe(403);
    expect(await call(route, 'GET', people.moderator.cookie)).toBe(200);
    expect(await call(route, 'GET', people.admin.cookie)).toBe(200);
  });

  it.each(adminGets)('GET %s is ADMIN only', async (route) => {
    expect(await call(route, 'GET', null)).toBe(401);
    expect(await call(route, 'GET', people.member.cookie)).toBe(403);
    expect(await call(route, 'GET', people.moderator.cookie)).toBe(403);
    expect(await call(route, 'GET', people.admin.cookie)).toBe(200);
  });

  it('the stats payload for a moderator carries no membership or activity numbers', async () => {
    currentHeaders = new Headers({ cookie: people.moderator.cookie });
    const { GET } = await import('@/app/api/admin/stats/route');
    const body = (await (await GET(new Request(`${ORIGIN}/api/admin/stats`))).json()) as { scope: string; stats: Record<string, unknown> };
    expect(body.scope).toBe('moderator');
    expect(body.stats).not.toHaveProperty('members');
    expect(body.stats).not.toHaveProperty('last7Days');
  });

  it.each([
    ['admin/reports/[id]', 'MODERATOR', { id: 'x' }, { action: 'RESOLVE_REPORT', reason: 'yeterince uzun gerekçe' }],
    ['admin/reports/[id]/assign', 'MODERATOR', { id: 'x' }, { assignToMe: true }],
    ['moderation/reports/[id]', 'MODERATOR', { id: 'x' }, { action: 'RESOLVE_REPORT', reason: 'yeterince uzun gerekçe' }],
    ['admin/users/[id]/ban', 'MODERATOR', { id: 'x' }, { reason: 'yeterince uzun gerekçe', durationDays: 1 }],
    ['admin/users/[id]/unban', 'MODERATOR', { id: 'x' }, { reason: 'yeterince uzun gerekçe' }],
    ['admin/users/[id]/warn', 'MODERATOR', { id: 'x' }, { message: 'yeterince uzun mesaj' }],
    ['admin/users/[id]/role', 'ADMIN', { id: 'x' }, { role: 'MODERATOR', reason: 'yeterince uzun gerekçe' }],
    ['admin/listings/[id]', 'MODERATOR', { id: 'x' }, { action: 'HIDE', reason: 'yeterince uzun gerekçe' }],
    ['admin/forum/topics/[id]', 'MODERATOR', { id: 'x' }, { action: 'hide', reason: 'yeterince uzun gerekçe' }],
    ['admin/forum/posts/[id]', 'MODERATOR', { id: 'x' }, { action: 'hide', reason: 'yeterince uzun gerekçe' }],
    ['admin/forum/categories', 'MODERATOR', {}, { action: 'archive', id: 'x', reason: 'yeterince uzun gerekçe' }],
    ['admin/moderation/submissions/[id]/approve', 'MODERATOR', { id: 'x' }, { expectedRevision: 1 }],
    ['admin/moderation/submissions/[id]/reject', 'MODERATOR', { id: 'x' }, { expectedRevision: 1, reason: 'yeterince uzun gerekçe' }],
    ['admin/moderation/remove', 'MODERATOR', {}, { target: 'LISTING', id: 'x', reason: 'yeterince uzun gerekçe' }],
    ['admin/deletion-requests/[id]', 'ADMIN', { id: 'x' }, { decision: 'DONE', note: 'yeterince uzun not' }],
  ] as const)('POST %s enforces %s before touching data', async (route, min, params, body) => {
    const opts = { params: params as Record<string, string>, body };
    expect(await call(route, 'POST', null, opts)).toBe(401);
    expect(await call(route, 'POST', people.member.cookie, opts)).toBe(403);
    if (min === 'ADMIN') expect(await call(route, 'POST', people.moderator.cookie, opts)).toBe(403);
    // Authorized callers get past the gate (the fake id is a 404, never a 401/403).
    const status = await call(route, 'POST', (min === 'ADMIN' ? people.admin : people.moderator).cookie, opts);
    expect([404, 409]).toContain(status);
  });

  it('rejects a cross-origin write even for an administrator', async () => {
    currentHeaders = new Headers({ cookie: people.admin.cookie, origin: 'https://evil.example' });
    const { POST } = await import('@/app/api/admin/users/[id]/warn/route');
    const response = await POST(
      new Request(`${ORIGIN}/api/admin/users/x/warn`, { method: 'POST', headers: currentHeaders, body: '{}' }),
      { params: Promise.resolve({ id: 'x' }) },
    );
    expect(response.status).toBe(403);
  });

  it('the audit endpoint exposes read access only', async () => {
    const mod = await import('@/app/api/admin/audit/route');
    expect(Object.keys(mod).sort()).toEqual(['GET']);
  });
});

describe('reports: creation, dedupe and workflow', () => {
  it('creates reports for every target type and refuses duplicates and self reports', async () => {
    const seller = people.seller;
    const listing = await f.listing({ universityId, sellerId: seller.id });
    const category = await f.category({ universityId });
    const topic = await f.topic({ universityId, categoryId: category.id, authorId: seller.id });
    const post = await f.post({ topicId: topic.id, authorId: seller.id });
    const reporter = people.member.actor;

    for (const input of [{ listingId: listing.id }, { targetUserId: seller.id }, { topicId: topic.id }, { postId: post.id }]) {
      const created = await svc.mod.createReport(reporter, { ...input, reason: 'Uygunsuz içerik olduğunu düşünüyorum.' });
      expect(created.status).toBe('OPEN');
      await rejects(svc.mod.createReport(reporter, { ...input, reason: 'Aynı içeriği tekrar bildiriyorum.' }), 409, 'DUPLICATE_REPORT');
    }
    await rejects(svc.mod.createReport(seller.actor, { listingId: listing.id, reason: 'Kendi ilanımı bildiriyorum.' }), 400, 'SELF_REPORT');
    await rejects(svc.mod.createReport(people.foreign.actor, { listingId: listing.id, reason: 'Başka kampüsten bildirim.' }), 404);
  });

  it('runs OPEN -> IN_REVIEW -> RESOLVED, audits each step and answers 409 for a closed report', async () => {
    const listing = await f.listing({ universityId, sellerId: people.seller.id });
    const report = await f.report({ universityId, reporterId: people.other.id, listingId: listing.id });
    const mod = people.moderator.actor;

    await rejects(svc.mod.reviewReport(people.member.actor, report.id, { action: 'START_REVIEW', reason: 'Üye bunu yapamaz yetkisiz.' }), 403);
    await svc.mod.reviewReport(mod, report.id, { action: 'START_REVIEW', reason: 'İncelemeyi başlatıyorum şimdi.' });
    await rejects(svc.mod.reviewReport(mod, report.id, { action: 'START_REVIEW', reason: 'Tekrar başlatma denemesi.' }), 409, 'INVALID_TRANSITION');
    // Wrong action for the target type.
    await rejects(svc.mod.reviewReport(mod, report.id, { action: 'VIEW_CONVERSATION', reason: 'İlan için sohbet incelenemez.' }), 400, 'INVALID_ACTION');
    // ADMIN may process reports too (the old service only allowed MODERATOR).
    const done = await svc.mod.reviewReport(people.admin.actor, report.id, { action: 'RESOLVE_REPORT', reason: 'Sorun yok, kapatıyorum bunu.' });
    expect(done.status).toBe('RESOLVED');
    await rejects(svc.mod.reviewReport(mod, report.id, { action: 'RESOLVE_REPORT', reason: 'Kapalı rapora tekrar işlem.' }), 409, 'REPORT_CLOSED');
    await rejects(svc.mod.reviewReport(mod, report.id, { action: 'DISMISS_REPORT', reason: 'Kapalı rapora tekrar işlem.' }), 409, 'REPORT_CLOSED');

    const actions = await db.moderationAction.findMany({ where: { reportId: report.id } });
    expect(actions.map((a) => a.action)).toEqual(['RESOLVE_REPORT']);
    const audit = await db.auditLog.findMany({ where: { universityId, targetType: 'REPORT', targetId: report.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['START_REVIEW', 'RESOLVE_REPORT']);
  });

  it('hides the reported listing, notifies the seller and can restore it to its previous status (ADMIN-only, returns to PENDING)', async () => {
    const listing = await db.listing.create({
      data: {
        universityId,
        sellerId: people.seller.id,
        title: 'Rezerve kitap',
        description: 'x',
        condition: 'GOOD',
        priceMode: 'FREE',
        priceKurus: 0,
        status: 'RESERVED',
        moderationStatus: 'APPROVED',
        publishedAt: new Date(),
      },
    });
    const report = await f.report({ universityId, reporterId: people.member.id, listingId: listing.id });
    const result = await svc.mod.reviewReport(people.moderator.actor, report.id, { action: 'HIDE_LISTING', reason: 'Kurallara aykırı ilan, gizleniyor.' });
    expect(result.status).toBe('RESOLVED');
    expect(await db.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({ status: 'HIDDEN', moderationStatus: 'REMOVED' });
    expect(await db.notification.count({ where: { userId: people.seller.id, type: 'SYSTEM', title: 'İlanın yayından kaldırıldı' } })).toBeGreaterThan(0);
    expect(await db.auditLog.count({ where: { targetType: 'LISTING', targetId: listing.id, action: 'HIDE_LISTING' } })).toBe(1);

    await rejects(svc.listings.moderateAdminListing(people.moderator.actor, listing.id, { action: 'HIDE', reason: 'Zaten gizli olan ilan.' }), 409, 'ALREADY_HIDDEN');
    await rejects(svc.listings.moderateAdminListing(people.moderator.actor, listing.id, { action: 'RESTORE', reason: 'Moderatör geri açamaz bu ilanı.' }), 403);
    await svc.listings.moderateAdminListing(people.admin.actor, listing.id, { action: 'RESTORE', reason: 'İnceleme tamamlandı, geri açıyorum.' });
    expect(await db.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({ status: 'RESERVED', moderationStatus: 'PENDING' });
    expect(await db.auditLog.count({ where: { targetType: 'LISTING', targetId: listing.id, action: 'RESTORE_LISTING' } })).toBe(1);
    await rejects(svc.listings.moderateAdminListing(people.member.actor, listing.id, { action: 'HIDE', reason: 'Üye gizleyemez bu ilanı.' }), 403);
  });

  it('keeps each conversation review bound to its own report (F-16)', async () => {
    const listing = await f.listing({ universityId, sellerId: people.seller.id });
    const makeConversation = async (buyerId: string, text: string) => {
      const conversation = await db.conversation.create({ data: { listingId: listing.id, buyerId } });
      await db.conversationMember.createMany({ data: [{ conversationId: conversation.id, userId: buyerId }, { conversationId: conversation.id, userId: people.seller.id }] });
      await db.message.create({ data: { conversationId: conversation.id, senderId: buyerId, clientMessageId: 'c1', body: text } });
      return conversation;
    };
    const first = await makeConversation(people.member.id, 'ilk sohbet mesajı');
    const second = await makeConversation(people.other.id, 'ikinci sohbet mesajı');
    const reportA = await f.report({ universityId, reporterId: people.member.id, conversationId: first.id });
    const reportB = await f.report({ universityId, reporterId: people.other.id, conversationId: second.id });

    const viewA = await svc.mod.reviewReport(people.moderator.actor, reportA.id, { action: 'VIEW_CONVERSATION', reason: 'Şikayet nedeniyle sohbeti inceledim.' });
    expect(viewA.messages?.map((m) => m.body)).toEqual(['ilk sohbet mesajı']);
    expect(viewA.status).toBe('OPEN');
    const viewB = await svc.mod.reviewReport(people.moderator.actor, reportB.id, { action: 'VIEW_CONVERSATION', reason: 'Şikayet nedeniyle sohbeti inceledim.' });
    expect(viewB.messages?.map((m) => m.body)).toEqual(['ikinci sohbet mesajı']);
    expect(await db.moderationAction.count({ where: { reportId: reportA.id, action: 'VIEW_CONVERSATION' } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: 'VIEW_CONVERSATION', targetId: first.id } })).toBe(1);
    await expect(svc.mod.reviewReport(people.moderator.actor, reportA.id, { action: 'VIEW_CONVERSATION', reason: 'kısa' })).rejects.toBeTruthy();
  });

  it('lists the queue with filters and a cursor, scoped to the campus', async () => {
    const category = await f.category({ universityId });
    const topic = await f.topic({ universityId, categoryId: category.id, authorId: people.seller.id });
    for (const reporter of [people.member, people.other]) await f.report({ universityId, reporterId: reporter.id, topicId: topic.id });
    const all = await svc.reports.listAdminReports(people.moderator.actor, { status: 'ACTIVE', limit: 2 });
    expect(all.items).toHaveLength(2);
    expect(all.nextCursor).not.toBeNull();
    const next = await svc.reports.listAdminReports(people.moderator.actor, { status: 'ACTIVE', limit: 100, cursor: all.nextCursor! });
    expect(next.items.every((i) => !all.items.some((a) => a.id === i.id))).toBe(true);
    const forum = await svc.reports.listAdminReports(people.moderator.actor, { targetType: 'FORUM_TOPIC' });
    expect(forum.items.every((i) => i.targetType === 'FORUM_TOPIC')).toBe(true);
    const ours = forum.items.filter((i) => i.targetId === topic.id);
    expect(ours).toHaveLength(2);
    expect(ours.every((i) => i.targetLabel === topic.title && i.duplicateCount === 1)).toBe(true);
    expect((await svc.reports.listAdminReports(people.foreign.actor, {}).catch((e: { status: number }) => e.status))).toBe(403);
    expect((await svc.reports.listAdminReports({ ...people.moderator.actor, universityId: foreignUniversityId }, {})).items).toHaveLength(0);

    const mine = await svc.reports.assignReport(people.moderator.actor, forum.items[0].id, { assignToMe: true });
    expect(mine.assigneeId).toBe(people.moderator.id);
    expect((await svc.reports.listAdminReports(people.moderator.actor, { assignee: 'me' })).items.map((i) => i.id)).toContain(forum.items[0].id);
  });

  it('moderates forum content through the forum module, including from a report', async () => {
    const category = await f.category({ universityId });
    const topic = await f.topic({ universityId, categoryId: category.id, authorId: people.seller.id });
    const report = await f.report({ universityId, reporterId: people.member.id, topicId: topic.id });
    await svc.mod.reviewReport(people.moderator.actor, report.id, { action: 'HIDE_TOPIC', reason: 'Konu kurallara aykırı, gizleniyor.' });
    expect(await db.forumTopic.findUniqueOrThrow({ where: { id: topic.id } })).toMatchObject({ status: 'HIDDEN', moderationStatus: 'REMOVED' });
    expect((await db.report.findUniqueOrThrow({ where: { id: report.id } })).status).toBe('RESOLVED');
    expect(await db.moderationAction.count({ where: { reportId: report.id, action: 'HIDE_TOPIC' } })).toBe(1);

    await rejects(svc.forum.moderateForumTopic(people.moderator.actor, topic.id, { action: 'restore', reason: 'Moderatör konuyu geri açamaz.' }), 403);
    await svc.forum.moderateForumTopic(people.admin.actor, topic.id, { action: 'restore', reason: 'Yeniden değerlendirildi, açıldı.' });
    expect(await db.forumTopic.findUniqueOrThrow({ where: { id: topic.id } })).toMatchObject({ status: 'OPEN', moderationStatus: 'PENDING' });
    await svc.forum.moderateForumTopic(people.moderator.actor, topic.id, { action: 'lock', reason: 'Tartışma uzadı, kilitleniyor.' });
    expect((await db.forumTopic.findUniqueOrThrow({ where: { id: topic.id } })).status).toBe('LOCKED');
    await rejects(svc.forum.moderateForumTopic(people.member.actor, topic.id, { action: 'unlock', reason: 'Üye kilit açamaz bu konuda.' }), 403);
    // Members create categories themselves, so moderators archive/rename them; creating through the admin API stays ADMIN-only.
    await rejects(svc.forum.manageForumCategory(people.member.actor, { action: 'archive', id: category.id, reason: 'Üye kategori yönetemez.' }), 403);
    await rejects(svc.forum.manageForumCategory(people.moderator.actor, { action: 'create', slug: `mod-${f.run}`, name: 'Moderatör kategorisi', reason: 'Moderatör kategori ekleyemez.' }), 403);
    await svc.forum.manageForumCategory(people.moderator.actor, { action: 'archive', id: category.id, reason: 'Kategori artık kullanılmıyor.' });
    expect((await db.forumCategory.findUniqueOrThrow({ where: { id: category.id } })).archivedAt).not.toBeNull();
    await svc.forum.manageForumCategory(people.admin.actor, { action: 'unarchive', id: category.id, reason: 'Kategori yeniden kullanılacak.' });
    expect((await db.forumCategory.findUniqueOrThrow({ where: { id: category.id } })).archivedAt).toBeNull();
  });
});

describe('user bans and roles', () => {
  it('enforces the duration and hierarchy rules', async () => {
    const mod = people.moderator.actor;
    await rejects(svc.users.banUser(mod, people.member.id, { reason: 'Uzun süreli yasak denemesi.', durationDays: 30 }), 403);
    await rejects(svc.users.banUser(mod, people.member.id, { reason: 'Süresiz yasak denemesi yapıyorum.', durationDays: null }), 403);
    await rejects(svc.users.banUser(mod, mod.userId, { reason: 'Kendimi yasaklamayı deniyorum.', durationDays: 1 }), 403);
    await rejects(svc.users.banUser(mod, people.moderator2.id, { reason: 'Eşit role yasak deniyorum.', durationDays: 1 }), 403);
    await rejects(svc.users.banUser(mod, people.admin.id, { reason: 'Yöneticiyi yasaklamayı deniyorum.', durationDays: 1 }), 403);
    await rejects(svc.users.banUser(people.admin.actor, people.admin2.id, { reason: 'Başka yöneticiyi yasaklama.', durationDays: 1 }), 403);
    await rejects(svc.users.banUser(people.admin.actor, people.admin.id, { reason: 'Kendimi yasaklamayı deniyorum.', durationDays: null }), 403);
    await rejects(svc.users.banUser(people.member.actor, people.other.id, { reason: 'Üye yasaklayamaz kimseyi.', durationDays: 1 }), 403);
    await rejects(svc.users.banUser(mod, people.foreign.id, { reason: 'Başka kampüsteki kullanıcı.', durationDays: 1 }), 404);
  });

  it('bans: flags, deletes sessions, audits, and the banned account gets 401 on the API', async () => {
    const victim = await person('MODERATOR', universityId, 'victim');
    expect(await call('admin/stats', 'GET', victim.cookie)).toBe(200);
    const result = await svc.users.banUser(people.admin.actor, victim.id, { reason: 'Kampüs kurallarını ihlal etti.', durationDays: null });
    expect(result.banned).toBe(true);
    const row = await db.user.findUniqueOrThrow({ where: { id: victim.id } });
    expect(row).toMatchObject({ banned: true, bannedUntil: null, bannedReason: 'Kampüs kurallarını ihlal etti.' });
    expect(await db.session.count({ where: { userId: victim.id } })).toBe(0);
    expect(await call('admin/stats', 'GET', victim.cookie)).toBe(401);
    expect(await db.auditLog.count({ where: { action: 'BAN_USER', targetId: victim.id, actorId: people.admin.id } })).toBe(1);
    expect(await db.moderationAction.count({ where: { action: 'BAN_USER', moderatorId: people.admin.id } })).toBeGreaterThan(0);
    await rejects(svc.users.banUser(people.admin.actor, victim.id, { reason: 'İkinci kez yasaklama denemesi.', durationDays: 1 }), 409, 'ALREADY_BANNED');
    await rejects(svc.users.unbanUser(people.moderator.actor, victim.id, { reason: 'Moderatör süresiz yasağı açamaz.' }), 403);
    await svc.users.unbanUser(people.admin.actor, victim.id, { reason: 'İtiraz kabul edildi, yasak kalkıyor.' });
    expect(await db.user.findUniqueOrThrow({ where: { id: victim.id } })).toMatchObject({ banned: false, bannedUntil: null });
    await rejects(svc.users.unbanUser(people.admin.actor, victim.id, { reason: 'Zaten yasaklı olmayan kullanıcı.' }), 409, 'NOT_BANNED');
  });

  it('lets a moderator ban for up to 7 days and lifts an expired temporary ban lazily', async () => {
    const target = await person('USER', universityId, 'tempban');
    await svc.users.banUser(people.moderator.actor, target.id, { reason: 'Kısa süreli uyarı yasağı veriyorum.', durationDays: 3 });
    const banned = await db.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(banned.bannedUntil!.getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    await svc.users.unbanUser(people.moderator.actor, target.id, { reason: 'Süreli yasağı erken kaldırıyorum.' });

    await db.user.update({ where: { id: target.id }, data: { banned: true, bannedUntil: new Date(Date.now() - 1000), bannedReason: 'eski' } });
    const page = await svc.users.listAdminUsers(people.moderator.actor, { q: `qa-${f.run}-tempban` });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].banned).toBe(false);
  });

  it('changes roles only for administrators, never your own', async () => {
    await rejects(svc.users.changeUserRole(people.moderator.actor, people.member.id, { role: 'MODERATOR', reason: 'Moderatör rol atayamaz.' }), 403);
    await rejects(svc.users.changeUserRole(people.admin.actor, people.admin.id, { role: 'USER', reason: 'Kendi rolümü düşürüyorum.' }), 403);
    const changed = await svc.users.changeUserRole(people.admin.actor, people.other.id, { role: 'MODERATOR', reason: 'Ekibe moderatör olarak katıldı.' });
    expect(changed.role).toBe('MODERATOR');
    expect(await db.auditLog.findFirst({ where: { action: 'CHANGE_ROLE', targetId: people.other.id } })).toMatchObject({ meta: { from: 'USER', to: 'MODERATOR' } });
    await svc.users.changeUserRole(people.admin.actor, people.other.id, { role: 'USER', reason: 'Moderatörlük görevi sona erdi.' });
    await rejects(svc.users.changeUserRole(people.admin.actor, people.other.id, { role: 'USER', reason: 'Zaten üye olan kullanıcı.' }), 409, 'NO_CHANGE');
  });

  it('warns a member with a SYSTEM notification and an audit row', async () => {
    await svc.users.warnUser(people.moderator.actor, people.member.id, { message: 'Lütfen ilan açıklamalarında kurallara uy.' });
    expect(await db.notification.count({ where: { userId: people.member.id, title: 'Moderasyon uyarısı' } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: 'WARN_USER', targetId: people.member.id } })).toBe(1);
  });
});

describe('deletion requests, audit log and statistics', () => {
  it('lists and resolves account deletion requests for administrators only, once', async () => {
    const requester = await person('USER', universityId, 'deleter');
    const request = await db.accountDeletionRequest.create({ data: { userId: requester.id, reason: 'Hesabımı silmek istiyorum.' } });
    await rejects(svc.deletion.listDeletionRequests(people.moderator.actor, {}), 403);
    const open = await svc.deletion.listDeletionRequests(people.admin.actor, { status: 'OPEN' });
    expect(open.items.map((i) => i.id)).toContain(request.id);
    await rejects(svc.deletion.resolveDeletionRequest(people.moderator.actor, request.id, { decision: 'DONE', note: 'Moderatör karar veremez.' }), 403);
    await svc.deletion.resolveDeletionRequest(people.admin.actor, request.id, { decision: 'DONE', note: 'Veriler operatör tarafından silindi.' });
    await rejects(svc.deletion.resolveDeletionRequest(people.admin.actor, request.id, { decision: 'REJECTED', note: 'İkinci karar denemesi.' }), 409, 'REQUEST_CLOSED');
    expect(await db.auditLog.count({ where: { action: 'RESOLVE_DELETION_REQUEST', targetId: request.id } })).toBe(1);
  });

  it('shows audit entries filtered, newest first, and refuses UPDATE/DELETE at the database', async () => {
    const page = await svc.audit.listAuditLog(people.moderator.actor, { action: 'BAN_USER' });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((i) => i.action === 'BAN_USER' && i.actor !== null)).toBe(true);
    const all = await svc.audit.listAuditLog(people.moderator.actor, { limit: 3 });
    expect(all.nextCursor).not.toBeNull();
    await rejects(svc.audit.listAuditLog(people.member.actor, {}), 403);
    await expect(db.auditLog.update({ where: { id: page.items[0].id }, data: { reason: 'tamper' } })).rejects.toBeTruthy();
    await expect(db.auditLog.delete({ where: { id: page.items[0].id } })).rejects.toBeTruthy();
  });

  it('reports real counts and zeros for an empty campus', async () => {
    const empty = (await f.university()).id;
    const view = await svc.stats.getAdminStats({ ...people.admin.actor, universityId: empty });
    expect(view.scope).toBe('admin');
    if (view.scope !== 'admin') return;
    expect(view.stats).toMatchObject({
      members: 0, activeListings: 0, openReports: 0, inReviewReports: 0, openDeletionRequests: 0, forumTopics: 0, forumPosts: 0,
      last7Days: { newListings: 0, messages: 0, offers: 0, forumTopics: 0, forumPosts: 0 },
    });
    const real = await svc.stats.getAdminStats(people.admin.actor);
    if (real.scope === 'admin') expect(real.stats.members).toBe(await db.profile.count({ where: { universityId, emailVerifiedAt: { not: null } } }));
  });
});
