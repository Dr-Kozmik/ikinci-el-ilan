import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFactories, createTestDb } from '../helpers/factories';

const db = createTestDb();
const f = createFactories(db);

let universityId: string;
let otherUniversityId: string;
let admin: { id: string };
let moderator: { id: string };
let member: { id: string };
let other: { id: string };
let otherCampusMember: { id: string };
let categoryId: string;

beforeAll(async () => {
  const campus = await f.campus();
  ({ admin, moderator, member, other } = campus);
  universityId = campus.university.id;
  const second = await f.campus();
  otherUniversityId = second.university.id;
  otherCampusMember = second.member;
  categoryId = (await f.category({ universityId })).id;
});

afterAll(async () => {
  try {
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('roles and notification types', () => {
  it('stores ADMIN users and FORUM notifications', async () => {
    expect(await db.user.findUniqueOrThrow({ where: { id: admin.id } })).toMatchObject({ role: 'ADMIN' });
    const row = await db.notification.create({
      data: { userId: member.id, type: 'FORUM', title: 'Yanıt', body: 'Konuna yanıt verildi.', href: '/forum/konu/x' },
    });
    expect(row.type).toBe('FORUM');
  });
});

describe('Report target generalization (F-09)', () => {
  it('rejects a report with no target or with several targets', async () => {
    const base = { universityId, reporterId: member.id, reason: 'Yeterince uzun gerekçe metni.' };
    await expect(db.report.create({ data: base })).rejects.toThrow(/Report_exactly_one_target/);
    const topic = await f.topic({ universityId, categoryId, authorId: other.id });
    const listing = await f.listing({ universityId, sellerId: other.id });
    await expect(db.report.create({ data: { ...base, listingId: listing.id, topicId: topic.id } })).rejects.toThrow(
      /Report_exactly_one_target/,
    );
    await expect(
      db.report.create({ data: { ...base, topicId: topic.id, targetUserId: other.id } }),
    ).rejects.toThrow(/Report_exactly_one_target/);
  });

  it('accepts exactly one target of every kind and keeps the legacy shapes valid', async () => {
    const reporterId = other.id;
    const topic = await f.topic({ universityId, categoryId, authorId: member.id });
    const post = await f.post({ topicId: topic.id, authorId: member.id });
    const listing = await f.listing({ universityId, sellerId: member.id });
    const conversation = await db.conversation.create({
      data: { listingId: listing.id, buyerId: reporterId, members: { create: [{ userId: member.id }, { userId: reporterId }] } },
    });
    for (const target of [
      { listingId: listing.id },
      { conversationId: conversation.id },
      { topicId: topic.id },
      { postId: post.id },
      { targetUserId: member.id },
    ]) {
      const created = await f.report({ universityId, reporterId, ...target });
      expect(created.status).toBe('OPEN');
    }
  });

  it('allows one active report per reporter and target, counting IN_REVIEW, but a new one after closure', async () => {
    const topic = await f.topic({ universityId, categoryId, authorId: member.id });
    const first = await f.report({ universityId, reporterId: other.id, topicId: topic.id });
    await expect(f.report({ universityId, reporterId: other.id, topicId: topic.id })).rejects.toMatchObject({ code: 'P2002' });
    await db.report.update({ where: { id: first.id }, data: { status: 'IN_REVIEW', assigneeId: moderator.id } });
    await expect(f.report({ universityId, reporterId: other.id, topicId: topic.id })).rejects.toMatchObject({ code: 'P2002' });
    // another reporter is not blocked
    await f.report({ universityId, reporterId: admin.id, topicId: topic.id });
    await db.report.update({ where: { id: first.id }, data: { status: 'RESOLVED' } });
    await f.report({ universityId, reporterId: other.id, topicId: topic.id });
    const user = await f.report({ universityId, reporterId: other.id, targetUserId: moderator.id, status: 'DISMISSED' });
    expect(user.status).toBe('DISMISSED');
    await f.report({ universityId, reporterId: other.id, targetUserId: moderator.id });
    await expect(f.report({ universityId, reporterId: other.id, targetUserId: moderator.id })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('ModerationAction no longer needs a report; assignee is cleared when the assignee is deleted', async () => {
    const action = await db.moderationAction.create({
      data: { moderatorId: moderator.id, action: 'WARN_USER', reason: 'Rapor dışı uyarı kaydı.' },
    });
    expect(action.reportId).toBeNull();
    const temp = await f.user({ role: 'MODERATOR', universityId });
    const topic = await f.topic({ universityId, categoryId, authorId: member.id });
    const report = await f.report({ universityId, reporterId: admin.id, topicId: topic.id, status: 'IN_REVIEW', assigneeId: temp.id });
    await db.profile.delete({ where: { userId: temp.id } });
    await db.user.delete({ where: { id: temp.id } });
    expect((await db.report.findUniqueOrThrow({ where: { id: report.id } })).assigneeId).toBeNull();
  });
});

describe('forum tables', () => {
  it('scopes category slugs per campus and validates the slug format', async () => {
    await expect(f.category({ universityId, slug: 'genel-test' })).resolves.toBeTruthy();
    await expect(f.category({ universityId, slug: 'genel-test' })).rejects.toMatchObject({ code: 'P2002' });
    await expect(f.category({ universityId: otherUniversityId, slug: 'genel-test' })).resolves.toBeTruthy();
    await expect(f.category({ universityId, slug: 'Genel Test' })).rejects.toThrow(/ForumCategory_slug_format/);
  });

  it('keeps topics inside their campus (composite foreign key) and enforces length checks', async () => {
    await expect(f.topic({ universityId: otherUniversityId, categoryId, authorId: otherCampusMember.id })).rejects.toMatchObject({ code: 'P2003' });
    await expect(f.topic({ universityId, categoryId, authorId: member.id, title: 'abcd' })).rejects.toThrow(/ForumTopic_title_length/);
    await expect(f.topic({ universityId, categoryId, authorId: member.id, body: 'x'.repeat(9) })).rejects.toThrow(/ForumTopic_body_length/);
    await expect(f.topic({ universityId, categoryId, authorId: member.id, body: 'x'.repeat(5001) })).rejects.toThrow(/ForumTopic_body_length/);
    const topic = await f.topic({ universityId, categoryId, authorId: member.id });
    await expect(f.post({ topicId: topic.id, authorId: other.id, body: '' })).rejects.toThrow(/ForumPost_body_length/);
    await expect(f.post({ topicId: topic.id, authorId: other.id, body: 'x'.repeat(3001) })).rejects.toThrow(/ForumPost_body_length/);
    await expect(db.forumTopic.update({ where: { id: topic.id }, data: { postCount: -1 } })).rejects.toThrow(/postCount_nonnegative/);
  });

  it('cascades posts and follows with their topic but restricts category, author and reported topics', async () => {
    const category = await f.category({ universityId });
    const topic = await f.topic({ universityId, categoryId: category.id, authorId: member.id });
    const post = await f.post({ topicId: topic.id, authorId: other.id });
    await db.forumTopicFollow.create({ data: { userId: other.id, topicId: topic.id } });
    await expect(db.forumTopicFollow.create({ data: { userId: other.id, topicId: topic.id } })).rejects.toMatchObject({ code: 'P2002' });

    await expect(db.forumCategory.delete({ where: { id: category.id } })).rejects.toMatchObject({ code: 'P2003' });
    await expect(db.user.delete({ where: { id: member.id } })).rejects.toMatchObject({ code: 'P2003' });

    const report = await f.report({ universityId, reporterId: admin.id, postId: post.id });
    await expect(db.forumTopic.delete({ where: { id: topic.id } })).rejects.toMatchObject({ code: 'P2003' });
    await db.report.delete({ where: { id: report.id } });

    await db.forumTopic.delete({ where: { id: topic.id } });
    expect(await db.forumPost.count({ where: { topicId: topic.id } })).toBe(0);
    expect(await db.forumTopicFollow.count({ where: { topicId: topic.id } })).toBe(0);
  });
});

describe('AuditLog is append-only', () => {
  it('accepts inserts, rejects UPDATE and DELETE, and restricts deleting the actor', async () => {
    const row = await db.auditLog.create({
      data: { universityId, actorId: moderator.id, action: 'HIDE_TOPIC', targetType: 'FORUM_TOPIC', targetId: 'x', reason: 'Test kaydı', meta: { a: 1 } },
    });
    await expect(db.auditLog.update({ where: { id: row.id }, data: { reason: 'değiştirildi' } })).rejects.toThrow(/append-only/);
    await expect(db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(db.auditLog.deleteMany({ where: { universityId } })).rejects.toThrow(/append-only/);
    await expect(db.user.delete({ where: { id: moderator.id } })).rejects.toMatchObject({ code: 'P2003' });
    expect(await db.auditLog.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ reason: 'Test kaydı', meta: { a: 1 } });
  });

  it('allows system rows without an actor and the explicit purge switch inside one transaction', async () => {
    const row = await db.auditLog.create({
      data: { universityId, actorId: null, action: 'PROMOTE_ROLE_CLI', targetType: 'USER', targetId: member.id, meta: { source: 'cli' } },
    });
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('kampus.audit_purge', 'on', true)`;
      await tx.auditLog.delete({ where: { id: row.id } });
    });
    expect(await db.auditLog.findUnique({ where: { id: row.id } })).toBeNull();
    // the switch did not leak to other transactions
    const again = await db.auditLog.create({ data: { universityId, action: 'WARN_USER', targetType: 'USER', targetId: member.id } });
    await expect(db.auditLog.delete({ where: { id: again.id } })).rejects.toThrow(/append-only/);
  });
});

describe('AccountDeletionRequest', () => {
  it('allows one OPEN request per user, then another once the first is closed', async () => {
    const user = await f.user({ universityId });
    const first = await db.accountDeletionRequest.create({ data: { userId: user.id, reason: 'Hesabımı kapatmak istiyorum.' } });
    await expect(db.accountDeletionRequest.create({ data: { userId: user.id } })).rejects.toMatchObject({ code: 'P2002' });
    await db.accountDeletionRequest.update({
      where: { id: first.id },
      data: { status: 'DONE', resolvedAt: new Date(), resolvedById: admin.id },
    });
    await expect(db.accountDeletionRequest.create({ data: { userId: user.id } })).resolves.toMatchObject({ status: 'OPEN' });
  });

  it('keeps status and resolvedAt consistent', async () => {
    const user = await f.user({ universityId });
    await expect(db.accountDeletionRequest.create({ data: { userId: user.id, resolvedAt: new Date() } })).rejects.toThrow(/resolution_consistent/);
    await expect(db.accountDeletionRequest.create({ data: { userId: user.id, status: 'REJECTED' } })).rejects.toThrow(/resolution_consistent/);
  });

  it('is removed with its user', async () => {
    const user = await f.user();
    await db.accountDeletionRequest.create({ data: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    expect(await db.accountDeletionRequest.count({ where: { userId: user.id } })).toBe(0);
  });
});

describe('forum search (pg_trgm)', () => {
  it('has the extension, the folding function and GIN trigram indexes', async () => {
    const extension = await db.$queryRaw<{ extname: string }[]>`SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(extension).toHaveLength(1);
    const indexes = await db.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND indexname IN ('ForumTopic_title_trgm_idx', 'ForumTopic_body_trgm_idx', 'ForumPost_body_trgm_idx')`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual(['ForumPost_body_trgm_idx', 'ForumTopic_body_trgm_idx', 'ForumTopic_title_trgm_idx']);
    for (const index of indexes) {
      expect(index.indexdef).toMatch(/USING gin/);
      expect(index.indexdef).toMatch(/gin_trgm_ops/);
    }
  });

  it('folds Turkish letters and case', async () => {
    const [row] = await db.$queryRaw<{ folded: string }[]>`SELECT kampus_fold('İSTANBUL ışık ŞĞÜÖÇ Âlim') AS folded`;
    expect(row.folded).toBe('istanbul isik sguoc alim');
  });

  it('finds topics regardless of ı/i, ş/s, ğ/g, case and uses the index', async () => {
    const category = await f.category({ universityId });
    const hit = await f.topic({ universityId, categoryId: category.id, authorId: member.id, title: 'Işık ve Şekil Termodinamiği', body: 'Final sınavı için çalışma grubu kuruyoruz.' });
    await f.topic({ universityId, categoryId: category.id, authorId: member.id, title: 'Yemekhane menüsü hakkında', body: 'Bu hafta ne var kimse biliyor mu acaba?' });
    const search = (q: string) =>
      db.$queryRaw<{ id: string }[]>`
        SELECT id FROM "ForumTopic"
        WHERE "universityId" = ${universityId}
          AND (kampus_fold(title) LIKE '%' || kampus_fold(${q}) || '%' OR kampus_fold(body) LIKE '%' || kampus_fold(${q}) || '%')`;
    for (const q of ['isik', 'IŞIK', 'sekil', 'termodinamigi', 'CALISMA grubu']) {
      expect((await search(q)).map((r) => r.id), q).toEqual([hit.id]);
    }
    expect(await search('olmayan kelime')).toEqual([]);

    const plan = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw<{ 'QUERY PLAN': string }[]>`
        EXPLAIN SELECT id FROM "ForumTopic" WHERE kampus_fold(title) LIKE '%' || kampus_fold('sekil') || '%'`;
    });
    expect(plan.map((r) => r['QUERY PLAN']).join('\n')).toMatch(/ForumTopic_title_trgm_idx/);

    const similar = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ForumTopic" WHERE "universityId" = ${universityId} AND kampus_fold(title) % kampus_fold('termodinamigi sekil')`;
    expect(similar.map((r) => r.id)).toContain(hit.id);
  });
});
