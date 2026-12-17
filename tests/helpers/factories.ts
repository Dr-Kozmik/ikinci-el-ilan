import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type ContentModerationStatus,
  type ForumPostStatus,
  type ForumTopicStatus,
  type ReportStatus,
  type UserRole,
} from '@/generated/prisma/client';

/**
 * Integration-test factories shared by every package (forum, admin, rate limits).
 *
 *   const db = createTestDb();
 *   const f = createFactories(db);
 *   afterAll(async () => { await f.cleanup(); await db.$disconnect(); });
 *   const { university } = await f.campus();           // university + moderator/admin/two members
 *   const topic = await f.topic({ universityId: university.id, authorId: member.id, categoryId: category.id });
 *
 * Everything created through a factory is recorded and removed by `cleanup()` in foreign-key order,
 * including AuditLog rows (the table is append-only; cleanup enables the documented purge switch for its
 * own transaction only). Data is synthetic: `*.invalid` addresses, random run ids, no real people.
 */
export function createTestDb(): PrismaClient {
  const url = process.env.INTEGRATION_DATABASE_URL;
  if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

type Created = {
  universities: string[];
  users: string[];
};

export function createFactories(db: PrismaClient, run: string = randomUUID().slice(0, 8)) {
  const created: Created = { universities: [], users: [] };
  let counter = 0;
  const next = () => `${run}-${(counter += 1)}`;

  async function university(overrides: { name?: string } = {}) {
    const slug = `t-${next()}`;
    const row = await db.university.create({ data: { slug, name: overrides.name ?? `Test kampüsü ${slug}` } });
    created.universities.push(row.id);
    return row;
  }

  /** A user; pass `universityId` to also give them a verified profile (needed to act as a member). */
  async function user(
    options: { role?: UserRole; banned?: boolean; universityId?: string; displayName?: string } = {},
  ) {
    const key = next();
    const row = await db.user.create({
      data: {
        name: options.displayName ?? `Test ${key}`,
        email: `${key}@example.invalid`,
        emailVerified: true,
        role: options.role ?? 'USER',
        banned: options.banned ?? false,
      },
    });
    created.users.push(row.id);
    if (options.universityId) {
      await db.profile.create({
        data: {
          userId: row.id,
          universityId: options.universityId,
          displayName: options.displayName ?? `Test ${key}`,
          emailVerifiedAt: new Date(),
        },
      });
    }
    return row;
  }

  /** One campus with an admin, a moderator and two ordinary members (all with profiles). */
  async function campus() {
    const uni = await university();
    const [admin, moderator, member, other] = [
      await user({ role: 'ADMIN', universityId: uni.id, displayName: 'Yonetici Test' }),
      await user({ role: 'MODERATOR', universityId: uni.id, displayName: 'Moderator Test' }),
      await user({ universityId: uni.id, displayName: 'Uye Bir' }),
      await user({ universityId: uni.id, displayName: 'Uye Iki' }),
    ];
    return { university: uni, admin, moderator, member, other };
  }

  async function category(options: { universityId: string; slug?: string; name?: string; archived?: boolean; sortOrder?: number }) {
    const slug = options.slug ?? `kategori-${next()}`;
    return db.forumCategory.create({
      data: {
        universityId: options.universityId,
        slug,
        name: options.name ?? `Kategori ${slug}`,
        sortOrder: options.sortOrder ?? 0,
        archivedAt: options.archived ? new Date() : null,
      },
    });
  }

  async function topic(options: {
    universityId: string;
    categoryId: string;
    authorId: string;
    title?: string;
    body?: string;
    status?: ForumTopicStatus;
    moderationStatus?: ContentModerationStatus;
    pinned?: boolean;
    createdAt?: Date;
  }) {
    const status = options.status ?? 'OPEN';
    const moderationStatus =
      options.moderationStatus ?? (status === 'HIDDEN' || status === 'DELETED' ? 'REMOVED' : 'APPROVED');
    const publishedAt = moderationStatus === 'APPROVED' ? (options.createdAt ?? new Date()) : null;
    return db.forumTopic.create({
      data: {
        universityId: options.universityId,
        categoryId: options.categoryId,
        authorId: options.authorId,
        title: options.title ?? `Örnek konu ${next()}`,
        body: options.body ?? 'Bu bir test konusunun metnidir.',
        status,
        moderationStatus,
        publishedAt,
        submittedAt: options.createdAt ?? new Date(),
        pinned: options.pinned ?? false,
        ...(options.createdAt ? { createdAt: options.createdAt, lastPostAt: options.createdAt } : {}),
      },
    });
  }

  async function post(options: {
    topicId: string;
    authorId: string;
    body?: string;
    status?: ForumPostStatus;
    createdAt?: Date;
  }) {
    return db.forumPost.create({
      data: {
        topicId: options.topicId,
        authorId: options.authorId,
        body: options.body ?? `Örnek yanıt ${next()}`,
        status: options.status ?? 'VISIBLE',
        ...(options.createdAt ? { createdAt: options.createdAt } : {}),
      },
    });
  }

  /** Exactly one of listingId/conversationId/topicId/postId/targetUserId must be given. */
  async function report(options: {
    universityId: string;
    reporterId: string;
    listingId?: string;
    conversationId?: string;
    topicId?: string;
    postId?: string;
    targetUserId?: string;
    status?: ReportStatus;
    assigneeId?: string;
    reason?: string;
  }) {
    const { reason, status, ...rest } = options;
    return db.report.create({
      data: { ...rest, status: status ?? 'OPEN', reason: reason ?? 'Test raporu için yeterince uzun bir gerekçe.' },
    });
  }

  async function listing(options: {
    universityId: string;
    sellerId: string;
    status?: 'DRAFT' | 'ACTIVE' | 'RESERVED' | 'SOLD' | 'ARCHIVED' | 'HIDDEN';
    moderationStatus?: ContentModerationStatus;
    title?: string;
  }) {
    const status = options.status ?? 'ACTIVE';
    const moderationStatus =
      options.moderationStatus ?? (status === 'DRAFT' ? 'DRAFT' : status === 'HIDDEN' ? 'REMOVED' : 'APPROVED');
    const now = new Date();
    return db.listing.create({
      data: {
        universityId: options.universityId,
        sellerId: options.sellerId,
        title: options.title ?? `Ders kitabı ${next()}`,
        description: 'Test ilanı',
        condition: 'GOOD',
        priceMode: 'SWAP',
        priceKurus: 0,
        status,
        moderationStatus,
        publishedAt: moderationStatus === 'APPROVED' ? now : null,
        submittedAt: moderationStatus === 'DRAFT' ? null : now,
      },
    });
  }

  /** Removes everything the factories created, plus dependent rows in the right order. Idempotent. */
  async function cleanup() {
    const universityIds = created.universities;
    const userIds = created.users;
    if (!universityIds.length && !userIds.length) return;
    await db.$transaction(async (tx) => {
      // AuditLog is append-only; this switch lasts for this transaction only and exists for test cleanup.
      await tx.$executeRaw`SELECT set_config('kampus.audit_purge', 'on', true)`;
      const inCampus = { universityId: { in: universityIds } };
      const byUser = { in: userIds };
      await tx.auditLog.deleteMany({ where: { OR: [inCampus, { actorId: byUser }] } });
      await tx.moderationAction.deleteMany({ where: { moderatorId: byUser } });
      await tx.moderationSubmission.deleteMany({ where: { OR: [inCampus, { authorId: byUser }] } });
      await tx.report.deleteMany({ where: { OR: [inCampus, { reporterId: byUser }] } });
      await tx.accountDeletionRequest.deleteMany({ where: { OR: [{ userId: byUser }, { resolvedById: byUser }] } });
      await tx.forumTopicFollow.deleteMany({ where: { userId: byUser } });
      await tx.forumPost.deleteMany({ where: { OR: [{ authorId: byUser }, { topic: inCampus }] } });
      await tx.forumTopic.deleteMany({ where: { OR: [inCampus, { authorId: byUser }] } });
      await tx.forumCategory.deleteMany({ where: inCampus });
      await tx.block.deleteMany({ where: { OR: [{ blockerId: byUser }, { blockedId: byUser }] } });
      await tx.notification.deleteMany({ where: { userId: byUser } });
      await tx.listing.updateMany({ where: inCampus, data: { acceptedOfferId: null } });
      await tx.offer.deleteMany({ where: { listing: inCampus } });
      await tx.conversation.deleteMany({ where: { listing: inCampus } });
      await tx.listing.deleteMany({ where: inCampus });
      await tx.profile.deleteMany({ where: { OR: [inCampus, { userId: byUser }] } });
      await tx.user.deleteMany({ where: { id: byUser } });
      await tx.university.deleteMany({ where: { id: { in: universityIds } } });
    });
    created.universities = [];
    created.users = [];
  }

  return { run, university, user, campus, category, topic, post, report, listing, cleanup };
}

export type Factories = ReturnType<typeof createFactories>;

/** Approves a listing directly in integration tests (marks PENDING submissions APPROVED and sets publishedAt). */
export async function approveListingForTest(db: PrismaClient, listingId: string, publishedAt: Date = new Date()) {
  return db.$transaction(async (tx) => {
    const listing = await tx.listing.update({
      where: { id: listingId },
      data: {
        status: 'ACTIVE',
        moderationStatus: 'APPROVED',
        publishedAt,
        submittedAt: publishedAt,
        moderatedAt: publishedAt,
        rejectionReason: null,
        removalReason: null,
      },
    });
    await tx.moderationSubmission.updateMany({
      where: { listingId, decision: 'PENDING' },
      data: { decision: 'APPROVED', decidedAt: publishedAt },
    });
    await tx.listingImage.updateMany({
      where: { listingId, revisionState: 'LIVE', moderationStatus: 'PENDING' },
      data: { moderationStatus: 'APPROVED', reviewedAt: publishedAt },
    });
    return listing;
  });
}

/** Approves a forum topic directly in integration tests (marks PENDING submissions APPROVED and sets publishedAt). */
export async function approveTopicForTest(db: PrismaClient, topicId: string, publishedAt: Date = new Date()) {
  return db.$transaction(async (tx) => {
    const topic = await tx.forumTopic.update({
      where: { id: topicId },
      data: {
        moderationStatus: 'APPROVED',
        publishedAt,
        submittedAt: publishedAt,
        moderatedAt: publishedAt,
        rejectionReason: null,
        removalReason: null,
      },
    });
    await tx.moderationSubmission.updateMany({
      where: { topicId, decision: 'PENDING' },
      data: { decision: 'APPROVED', decidedAt: publishedAt },
    });
    return topic;
  });
}
