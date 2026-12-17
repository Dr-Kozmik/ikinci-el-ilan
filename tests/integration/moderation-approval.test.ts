import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';
import { createFactories } from '../helpers/factories';
import { createSessionCookie } from '../helpers/admin-session';

const storageMocks = vi.hoisted(() => ({
  readStoredListingImage: vi.fn(async () => ({
    body: new ReadableStream(),
    mimeType: 'image/webp',
    sizeBytes: 10,
  })),
  storeListingImage: vi.fn(async () => {}),
  discardStoredListingImage: vi.fn(async () => {}),
  readStoredListingFile: vi.fn(async () => ({
    body: new ReadableStream(),
    mimeType: 'application/pdf',
    sizeBytes: 10,
  })),
  storeListingFile: vi.fn(async () => {}),
  discardStoredListingFile: vi.fn(async () => {}),
}));

vi.mock('@/lib/storage', () => storageMocks);

let currentHeaders = new Headers();
vi.mock('next/headers', () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined }),
}));

// Env must be set before importing app modules (db, auth, rate-limit).
const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) {
  throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
}
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { publicListingListWhere } = await import('@/features/listings/access');
const {
  createListing,
  getListing,
  listOwnListings,
  publishListing,
  updateListing,
} = await import('@/features/listings/service');
const { deleteListingImage, getListingImage, uploadListingImage } = await import('@/features/listings/images');
const { searchListings } = await import('@/features/search/service');
const { listFavorites, setFavorite } = await import('@/features/favorites/service');
const {
  createOrGetConversation,
  getConversation,
  listMessages,
  sendMessage,
} = await import('@/features/conversations/service');
const { createOffer } = await import('@/features/offers/service');
const { createReport } = await import('@/features/moderation/service');
const {
  createPost,
  createTopic,
  getTopic,
  listCategories,
  listPosts,
  listTopics,
  setFollow,
  updateTopic,
} = await import('@/features/forum/service');
const { searchForum } = await import('@/features/forum/search');
const {
  approveSubmission,
  getModerationSubmission,
  listModerationQueue,
  rejectSubmission,
  removeContent,
} = await import('@/features/admin/moderation-queue');
const { getAdminStats } = await import('@/features/admin/stats');

const ORIGIN = 'http://localhost:3000';
const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';

type Role = 'USER' | 'MODERATOR' | 'ADMIN';
type TestPerson = { id: string; cookie: string; actor: Actor };

const f = createFactories(db);
let universityId: string;
let forumCategoryId: string;
let forumCategorySlug: string;
let previousDomainUniversityId: string | null = null;
let createdDomain = false;
let guest: GuestViewer;

const people = {} as Record<'admin' | 'moderator' | 'moderator2' | 'userA' | 'userB' | 'userC', TestPerson>;

async function makePerson(role: Role, label: string): Promise<TestPerson> {
  const user = await f.user({ role, universityId, displayName: `ModTest ${label}` });
  await db.user.update({
    where: { id: user.id },
    data: { email: `mod-${f.run}-${label}@${CAMPUS_DOMAIN}` },
  });
  const cookie = await createSessionCookie(db, user.id, SECRET);
  const actor = {
    id: user.id,
    userId: user.id,
    universityId,
    role,
    displayName: `ModTest ${label}`,
  } as Actor;
  return { id: user.id, cookie, actor };
}

type RouteHandler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

const ROUTE_LOADERS = {
  'listings': () => import('@/app/api/listings/route'),
  'listings/[id]': () => import('@/app/api/listings/[id]/route'),
  'listings/[id]/submit': () => import('@/app/api/listings/[id]/submit/route'),
  'forum/topics': () => import('@/app/api/forum/topics/route'),
  'forum/topics/[id]': () => import('@/app/api/forum/topics/[id]/route'),
  'forum/topics/[id]/submit': () => import('@/app/api/forum/topics/[id]/submit/route'),
  'admin/moderation/queue': () => import('@/app/api/admin/moderation/queue/route'),
  'admin/moderation/submissions/[id]': () => import('@/app/api/admin/moderation/submissions/[id]/route'),
  'admin/moderation/submissions/[id]/approve': () =>
    import('@/app/api/admin/moderation/submissions/[id]/approve/route'),
  'admin/moderation/submissions/[id]/reject': () =>
    import('@/app/api/admin/moderation/submissions/[id]/reject/route'),
  'admin/moderation/remove': () => import('@/app/api/admin/moderation/remove/route'),
} as const;

type RouteName = keyof typeof ROUTE_LOADERS;

async function callRoute(
  route: RouteName,
  method: 'GET' | 'POST' | 'PATCH',
  cookie: string | null,
  opts: { query?: string; body?: unknown; params?: Record<string, string> } = {},
): Promise<Response> {
  const mod = (await ROUTE_LOADERS[route]()) as Record<string, RouteHandler>;
  const hasBody = method !== 'GET';
  const headers = new Headers({
    ...(cookie ? { cookie } : {}),
    ...(hasBody ? { origin: ORIGIN, 'content-type': 'application/json' } : {}),
  });
  currentHeaders = headers;
  const request = new Request(`${ORIGIN}/api/${route}${opts.query ?? ''}`, {
    method,
    headers,
    body: hasBody ? JSON.stringify(opts.body ?? {}) : undefined,
  });
  return mod[method](request, { params: Promise.resolve(opts.params ?? {}) });
}

async function makePngBlob(r: number, g: number, b: number): Promise<Blob> {
  const buffer = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(buffer)], { type: 'image/png' });
}

async function expectImageReadable(viewer: Actor | GuestViewer, imageId: string) {
  const result = await getListingImage(viewer, imageId);
  expect(result.mimeType).toBe('image/webp');
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeAll(async () => {
  const uni = await f.university({ name: `Moderation Test ${f.run}` });
  universityId = uni.id;

  const existingDomain = await db.universityDomain.findUnique({
    where: { domain: CAMPUS_DOMAIN },
    select: { universityId: true },
  });
  if (existingDomain) {
    previousDomainUniversityId = existingDomain.universityId;
    await db.universityDomain.update({
      where: { domain: CAMPUS_DOMAIN },
      data: { universityId },
    });
  } else {
    await db.universityDomain.create({ data: { universityId, domain: CAMPUS_DOMAIN } });
    createdDomain = true;
  }

  people.admin = await makePerson('ADMIN', 'admin');
  people.moderator = await makePerson('MODERATOR', 'mod1');
  people.moderator2 = await makePerson('MODERATOR', 'mod2');
  people.userA = await makePerson('USER', 'usera');
  people.userB = await makePerson('USER', 'userb');
  people.userC = await makePerson('USER', 'userc');

  guest = { guest: true, universityId, userId: null, role: 'GUEST' };

  const cat = await f.category({ universityId, name: `Dersler ${f.run}` });
  forumCategoryId = cat.id;
  forumCategorySlug = cat.slug;
});

afterAll(async () => {
  try {
    if (createdDomain) {
      await db.universityDomain.deleteMany({ where: { domain: CAMPUS_DOMAIN, universityId } });
    } else if (previousDomainUniversityId) {
      await db.universityDomain.update({
        where: { domain: CAMPUS_DOMAIN },
        data: { universityId: previousDomainUniversityId },
      });
    }
    const allUserIds = Object.values(people).map((p) => p.id);
    if (allUserIds.length > 0) {
      await db.session.deleteMany({ where: { userId: { in: allUserIds } } });
      await db.userEvent.deleteMany({ where: { userId: { in: allUserIds } } });
      await db.userEventCounter.deleteMany({ where: { userId: { in: allUserIds } } });
      await db.favorite.deleteMany({ where: { userId: { in: allUserIds } } });
    }
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('mandatory moderation approval workflow (Spec §7)', () => {
  // Shared across Scenario 1 -> Scenario 2
  let s1ListingId = '';
  let s1ImageId = '';
  let s1SubmissionId = '';
  const s1Keyword = `kuantum${f.run}`;

  it('Scenario 1: pending listing is hidden from other members/guests across every read/write path, visible to owner and moderators', async () => {
    const draft = await createListing(people.userA.actor, {
      title: `Kuantum Fizik ${s1Keyword}`,
      description: 'Temiz kullanılmış kampüs fizik ders kitabı, notsuz.',
      condition: 'GOOD',
      priceMode: 'FREE',
    });
    expect(draft.moderationStatus).toBe('DRAFT');
    expect(draft.status).toBe('DRAFT');

    const img = await uploadListingImage(people.userA.actor, draft.id, await makePngBlob(20, 120, 80));
    s1ListingId = draft.id;
    s1ImageId = img.id;

    // Submit for moderation review
    const submitted = await publishListing(people.userA.actor, draft.id);
    expect(submitted.moderationStatus).toBe('PENDING');
    expect(submitted.status).toBe('ACTIVE');
    expect(submitted.publishedAt).toBeNull();
    expect(submitted.submittedAt).toBeTruthy();

    // Idempotent double-submit via service AND /api/listings/[id]/submit route alias
    const secondSubmit = await publishListing(people.userA.actor, draft.id);
    expect(secondSubmit.moderationStatus).toBe('PENDING');

    const aliasRes = await callRoute('listings/[id]/submit', 'POST', people.userA.cookie, {
      params: { id: draft.id },
    });
    expect(aliasRes.status).toBe(200);
    const aliasBody = (await aliasRes.json()) as { moderationStatus: string };
    expect(aliasBody.moderationStatus).toBe('PENDING');

    const subCount = await db.moderationSubmission.count({ where: { listingId: draft.id } });
    expect(subCount).toBe(1);

    // B and guest cannot see it in search/list, query search, detail, public profile, image, favorite, conversation, offer, report
    const listB = await searchListings(people.userB.actor, { limit: 50 });
    expect(listB.items.some((item) => item.id === draft.id)).toBe(false);
    const queryB = await searchListings(people.userB.actor, { q: s1Keyword, limit: 50 });
    expect(queryB.items.some((item) => item.id === draft.id)).toBe(false);

    const listGuest = await searchListings(guest, { limit: 50 });
    expect(listGuest.items.some((item) => item.id === draft.id)).toBe(false);
    const queryGuest = await searchListings(guest, { q: s1Keyword, limit: 50 });
    expect(queryGuest.items.some((item) => item.id === draft.id)).toBe(false);

    await expect(getListing(people.userB.actor, draft.id)).rejects.toMatchObject({
      status: 404,
      code: 'LISTING_NOT_FOUND',
    });
    await expect(getListing(guest, draft.id)).rejects.toMatchObject({
      status: 404,
      code: 'LISTING_NOT_FOUND',
    });

    const publicProfileListings = await db.listing.findMany({
      where: { sellerId: people.userA.id, ...publicListingListWhere(universityId) },
      select: { id: true },
    });
    expect(publicProfileListings.some((row) => row.id === draft.id)).toBe(false);

    await expect(getListingImage(people.userB.actor, img.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });
    await expect(getListingImage(guest, img.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });

    await expect(setFavorite(people.userB.actor, draft.id, true)).rejects.toMatchObject({
      status: 404,
      code: 'LISTING_NOT_FOUND',
    });

    await expect(createOrGetConversation(people.userB.actor, draft.id)).rejects.toMatchObject({
      status: 409,
      code: 'LISTING_NOT_APPROVED',
    });

    // Even if an attacker tries to create an offer against a non-existent conversation or pending listing
    await expect(
      createOffer(people.userB.actor, 'nonexistent_conv_id', { clientOfferId: randomUUID() }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      createReport(people.userB.actor, {
        listingId: draft.id,
        reason: 'Onaysız ilan hakkında şikâyet denemesi.',
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    // Owner A CAN view detail, read image, and see it in own listings pending tab & counts
    const ownDetail = await getListing(people.userA.actor, draft.id);
    expect(ownDetail.moderationStatus).toBe('PENDING');
    expect(ownDetail.images).toEqual([expect.objectContaining({ id: img.id, moderationStatus: 'PENDING' })]);
    await expectImageReadable(people.userA.actor, img.id);

    const ownPending = await listOwnListings(people.userA.actor, { tab: 'pending' });
    expect(ownPending.items.some((item) => item.id === draft.id)).toBe(true);
    expect(ownPending.counts.pending).toBeGreaterThanOrEqual(1);
    expect(ownPending.counts.live).toBe(0);

    // Moderator sees submission in queue + detail with staff-authorized image URL, waitingMs, and received MODERATION notification
    const queue = await listModerationQueue(people.moderator.actor, {
      target: 'LISTING',
      decision: 'PENDING',
    });
    const queueItem = queue.items.find((item) => item.targetId === draft.id);
    expect(queueItem).toBeDefined();
    expect(queueItem?.kind).toBe('INITIAL');
    expect(queueItem?.revision).toBe(1);
    expect(queueItem?.waitingMs).toBeGreaterThanOrEqual(0);
    expect(queueItem?.thumbnailUrl).toBe(`/api/images/${img.id}`);
    s1SubmissionId = queueItem!.id;

    const detail = await getModerationSubmission(people.moderator.actor, s1SubmissionId);
    expect(detail.submission.revision).toBe(1);
    expect(detail.submission.decision).toBe('PENDING');
    expect(detail.images).toEqual([
      expect.objectContaining({ id: img.id, imageUrl: `/api/images/${img.id}` }),
    ]);
    await expectImageReadable(people.moderator.actor, img.id);

    const staffNotification = await db.notification.findFirst({
      where: {
        userId: people.moderator.id,
        type: 'MODERATION',
        href: `/yonetim/onay/${s1SubmissionId}`,
      },
    });
    expect(staffNotification).not.toBeNull();
  });

  it('Scenario 2: approval publishes with server publishedAt, orders newest first, notifies author, and rejects double/stale approve with 409', async () => {
    const beforeApprove = new Date();
    const approved = await approveSubmission(people.moderator.actor, s1SubmissionId, {
      expectedRevision: 1,
    });
    const afterApprove = new Date();

    expect(approved).toMatchObject({
      ok: true,
      submissionId: s1SubmissionId,
      decision: 'APPROVED',
      target: 'LISTING',
      targetId: s1ListingId,
      kind: 'INITIAL',
    });
    expect(approved.publishedAt).toBeTruthy();
    const publishedTime = new Date(approved.publishedAt!).getTime();
    expect(publishedTime).toBeGreaterThanOrEqual(beforeApprove.getTime() - 1000);
    expect(publishedTime).toBeLessThanOrEqual(afterApprove.getTime() + 1000);

    // Now visible in search and detail + image readable for B and guest
    const searchB = await searchListings(people.userB.actor, { limit: 50 });
    expect(searchB.items.some((item) => item.id === s1ListingId)).toBe(true);
    const searchGuest = await searchListings(guest, { limit: 50 });
    expect(searchGuest.items.some((item) => item.id === s1ListingId)).toBe(true);

    expect((await getListing(people.userB.actor, s1ListingId)).title).toContain('Kuantum Fizik');
    expect((await getListing(guest, s1ListingId)).title).toContain('Kuantum Fizik');
    await expectImageReadable(people.userB.actor, s1ImageId);
    await expectImageReadable(guest, s1ImageId);

    // Author received MODERATION approval notification
    const approvalNotif = await db.notification.findFirst({
      where: {
        userId: people.userA.id,
        type: 'MODERATION',
        href: `/ilan/${s1ListingId}`,
        title: { contains: 'onaylandı' },
      },
    });
    expect(approvalNotif).not.toBeNull();

    // Double approve -> 409 STALE_SUBMISSION
    await expect(
      approveSubmission(people.admin.actor, s1SubmissionId, { expectedRevision: 1 }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_SUBMISSION' });

    // Only ONE APPROVE_LISTING audit row and ONE ModerationAction for this submission
    const auditCount = await db.auditLog.count({
      where: { universityId, targetId: s1ListingId, action: 'APPROVE_LISTING' },
    });
    expect(auditCount).toBe(1);
    const actionCount = await db.moderationAction.count({
      where: { submissionId: s1SubmissionId, action: 'APPROVE_LISTING' },
    });
    expect(actionCount).toBe(1);

    // Verify publishedAt DESC ordering & stale expectedRevision on a second listing
    await sleep(25);
    const newer = await createListing(people.userA.actor, {
      title: `Daha Yeni Onaylı Kitap ${f.run}`,
      description: 'İkinci onaylanan ders kitabı açıklaması.',
      condition: 'LIKE_NEW',
      priceMode: 'FREE',
    });
    await publishListing(people.userA.actor, newer.id);
    const newerQueue = await listModerationQueue(people.moderator.actor, {
      target: 'LISTING',
      decision: 'PENDING',
    });
    const newerSub = newerQueue.items.find((item) => item.targetId === newer.id);
    expect(newerSub).toBeDefined();

    // Stale expectedRevision (99 instead of 1) -> 409 STALE_SUBMISSION
    await expect(
      approveSubmission(people.moderator.actor, newerSub!.id, { expectedRevision: 99 }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_SUBMISSION' });

    await approveSubmission(people.moderator.actor, newerSub!.id, { expectedRevision: 1 });
    const ordered = await searchListings(guest, { limit: 50 });
    const idxNewer = ordered.items.findIndex((item) => item.id === newer.id);
    const idxOlder = ordered.items.findIndex((item) => item.id === s1ListingId);
    expect(idxNewer).toBeGreaterThanOrEqual(0);
    expect(idxOlder).toBeGreaterThan(idxNewer);
  });

  it('Scenario 3: reject requires valid reason, notifies author, allows edit and resubmit as revision 2', async () => {
    const draft = await createListing(people.userA.actor, {
      title: `Eksik Bilgi Kitabı ${f.run}`,
      description: 'Çok kısa açıklama ama on karakterden uzun.',
      condition: 'FAIR',
      priceMode: 'FREE',
    });
    await publishListing(people.userA.actor, draft.id);

    const queue1 = await listModerationQueue(people.moderator.actor, {
      target: 'LISTING',
      decision: 'PENDING',
    });
    const sub1 = queue1.items.find((item) => item.targetId === draft.id);
    expect(sub1).toBeDefined();
    expect(sub1!.revision).toBe(1);

    // Reject without reason or with short reason (<10 chars) -> 400
    const missingReasonRes = await callRoute(
      'admin/moderation/submissions/[id]/reject',
      'POST',
      people.moderator.cookie,
      { params: { id: sub1!.id }, body: { expectedRevision: 1 } },
    );
    expect(missingReasonRes.status).toBe(400);

    const shortReasonRes = await callRoute(
      'admin/moderation/submissions/[id]/reject',
      'POST',
      people.moderator.cookie,
      { params: { id: sub1!.id }, body: { expectedRevision: 1, reason: 'kısa' } },
    );
    expect(shortReasonRes.status).toBe(400);

    // Reject with valid reason
    const rejectReason = 'Kitabın basım yılı ve durumu açıklamada belirtilmelidir.';
    const rejected = await rejectSubmission(people.moderator.actor, sub1!.id, {
      expectedRevision: 1,
      reason: rejectReason,
    });
    expect(rejected).toMatchObject({ ok: true, decision: 'REJECTED', reason: rejectReason });

    // Author sees REJECTED + rejectionReason in detail and ownListings rejected tab
    const detailA = await getListing(people.userA.actor, draft.id);
    expect(detailA.moderationStatus).toBe('REJECTED');
    expect(detailA.rejectionReason).toBe(rejectReason);

    const rejectedTab = await listOwnListings(people.userA.actor, { tab: 'rejected' });
    expect(rejectedTab.items.some((item) => item.id === draft.id && item.rejectionReason === rejectReason)).toBe(true);
    expect(rejectedTab.counts.rejected).toBeGreaterThanOrEqual(1);

    const rejectNotif = await db.notification.findFirst({
      where: {
        userId: people.userA.id,
        type: 'MODERATION',
        body: { contains: rejectReason },
      },
    });
    expect(rejectNotif).not.toBeNull();

    // Author edits rejected listing -> stays REJECTED
    const edited = await updateListing(people.userA.actor, draft.id, {
      description: '2024 basım, kapak temiz, sayfalarda çizik yok.',
    });
    expect(edited.moderationStatus).toBe('REJECTED');

    // Author resubmits -> new submission with revision 2 in queue, previous stays REJECTED
    const resubmitted = await publishListing(people.userA.actor, draft.id);
    expect(resubmitted.moderationStatus).toBe('PENDING');
    expect(resubmitted.rejectionReason).toBeNull();

    const queue2 = await listModerationQueue(people.moderator.actor, {
      target: 'LISTING',
      decision: 'PENDING',
    });
    const sub2 = queue2.items.find((item) => item.targetId === draft.id);
    expect(sub2).toBeDefined();
    expect(sub2!.revision).toBe(2);

    const sub2Detail = await getModerationSubmission(people.moderator.actor, sub2!.id);
    expect(sub2Detail.history).toHaveLength(2);
    expect(sub2Detail.history.map((h) => ({ rev: h.revision, decision: h.decision }))).toEqual([
      { rev: 2, decision: 'PENDING' },
      { rev: 1, decision: 'REJECTED' },
    ]);
  });

  it('Scenario 4: EDIT keeps live version for both listings (approve/reject/non-significant) and forum topics (minor/approve/reject)', async () => {
    // --- Listing EDIT approve path ---
    const draft = await createListing(people.userA.actor, {
      title: 'Eski Başlık',
      description: 'Onaylanacak ilk sürüm kitap açıklaması.',
      condition: 'GOOD',
      priceMode: 'FREE',
    });
    const imgOld = await uploadListingImage(people.userA.actor, draft.id, await makePngBlob(10, 80, 40));
    const imgOldRow = await db.listingImage.findUniqueOrThrow({
      where: { id: imgOld.id },
      select: { storageKey: true },
    });
    await publishListing(people.userA.actor, draft.id);

    const initialSub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(people.admin.actor, initialSub.id, { expectedRevision: initialSub.revision });

    const approvedListingRow = await db.listing.findUniqueOrThrow({
      where: { id: draft.id },
      select: { publishedAt: true },
    });
    expect(approvedListingRow.publishedAt).not.toBeNull();
    const publishedAtT1 = approvedListingRow.publishedAt!;

    // Update title, upload imgNew (PROPOSED), delete imgOld (PROPOSED_DELETE)
    await updateListing(people.userA.actor, draft.id, { title: 'Yeni Başlık' });
    const imgNew = await uploadListingImage(people.userA.actor, draft.id, await makePngBlob(200, 40, 40));
    await deleteListingImage(people.userA.actor, draft.id, imgOld.id);

    // Before approval: B and guest STILL see Eski Başlık & imgOld; imgNew is 404
    const searchB = await searchListings(people.userB.actor, { limit: 50 });
    const cardB = searchB.items.find((item) => item.id === draft.id);
    expect(cardB?.title).toBe('Eski Başlık');
    expect(cardB?.imageUrl).toBe(`/api/images/${imgOld.id}`);

    const detailB = await getListing(people.userB.actor, draft.id);
    expect(detailB.title).toBe('Eski Başlık');
    expect(detailB.images.map((i) => i.id)).toEqual([imgOld.id]);

    const detailGuest = await getListing(guest, draft.id);
    expect(detailGuest.title).toBe('Eski Başlık');
    expect(detailGuest.images.map((i) => i.id)).toEqual([imgOld.id]);

    await expect(getListingImage(people.userB.actor, imgNew.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });
    await expect(getListingImage(guest, imgNew.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });
    await expectImageReadable(people.userB.actor, imgOld.id);
    await expectImageReadable(guest, imgOld.id);

    // Owner A sees pendingEdit with Yeni Başlık, imgNew, deletedImageIds: [imgOld.id]
    const detailA = await getListing(people.userA.actor, draft.id);
    expect(detailA.title).toBe('Eski Başlık');
    expect(detailA.pendingEdit).toMatchObject({
      title: 'Yeni Başlık',
      deletedImageIds: [imgOld.id],
    });
    expect(detailA.pendingEdit?.proposedImages.map((i) => i.id)).toContain(imgNew.id);

    // Moderator sees field-by-field diff and can read imgNew
    const editQueue = await listModerationQueue(people.moderator.actor, {
      target: 'LISTING',
      decision: 'PENDING',
    });
    const editSub = editQueue.items.find((item) => item.targetId === draft.id && item.kind === 'EDIT');
    expect(editSub).toBeDefined();

    const editSubDetail = await getModerationSubmission(people.moderator.actor, editSub!.id);
    expect(editSubDetail.diff).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'title', before: 'Eski Başlık', after: 'Yeni Başlık' }),
        expect.objectContaining({ field: 'images' }),
      ]),
    );
    await expectImageReadable(people.moderator.actor, imgNew.id);

    // Admin approves EDIT -> new title/image live, imgOld deleted + discardStoredListingImage called, publishedAt unchanged
    storageMocks.discardStoredListingImage.mockClear();
    await sleep(20);
    await approveSubmission(people.admin.actor, editSub!.id, { expectedRevision: editSub!.revision });

    const liveAfterApproveB = await getListing(people.userB.actor, draft.id);
    expect(liveAfterApproveB.title).toBe('Yeni Başlık');
    expect(liveAfterApproveB.images.map((i) => i.id)).toEqual([imgNew.id]);

    const liveAfterApproveGuest = await getListing(guest, draft.id);
    expect(liveAfterApproveGuest.title).toBe('Yeni Başlık');
    expect(liveAfterApproveGuest.images.map((i) => i.id)).toEqual([imgNew.id]);

    await expectImageReadable(people.userB.actor, imgNew.id);
    await expectImageReadable(guest, imgNew.id);
    await expect(getListingImage(people.userA.actor, imgOld.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });
    expect(storageMocks.discardStoredListingImage).toHaveBeenCalledWith(imgOldRow.storageKey);

    const rowAfterEditApprove = await db.listing.findUniqueOrThrow({
      where: { id: draft.id },
      select: { publishedAt: true },
    });
    expect(rowAfterEditApprove.publishedAt?.getTime()).toBe(publishedAtT1.getTime());

    const editApproveNotif = await db.notification.findFirst({
      where: {
        userId: people.userA.id,
        type: 'MODERATION',
        body: 'Düzenlemen onaylandı, ilanın güncellendi.',
      },
    });
    expect(editApproveNotif).not.toBeNull();

    // --- Listing EDIT reject path ---
    await updateListing(people.userA.actor, draft.id, { title: 'Reddedilecek Başlık' });
    const imgReject = await uploadListingImage(people.userA.actor, draft.id, await makePngBlob(250, 200, 10));
    const imgRejectRow = await db.listingImage.findUniqueOrThrow({
      where: { id: imgReject.id },
      select: { storageKey: true },
    });

    const editRejectSub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, revision: true },
    });

    storageMocks.discardStoredListingImage.mockClear();
    const editRejectReason = 'Yeni başlık ve fotoğraf ilan kurallarına uygun değil.';
    await rejectSubmission(people.admin.actor, editRejectSub.id, {
      expectedRevision: editRejectSub.revision,
      reason: editRejectReason,
    });

    // Live listing stays Yeni Başlık (APPROVED), imgReject removed from DB + storage (404 even for A)
    const liveAfterReject = await getListing(people.userA.actor, draft.id);
    expect(liveAfterReject.title).toBe('Yeni Başlık');
    expect(liveAfterReject.moderationStatus).toBe('APPROVED');
    expect(liveAfterReject.pendingEdit).toBeNull();

    await expect(getListingImage(people.userA.actor, imgReject.id)).rejects.toMatchObject({
      status: 404,
      code: 'IMAGE_NOT_FOUND',
    });
    expect(storageMocks.discardStoredListingImage).toHaveBeenCalledWith(imgRejectRow.storageKey);

    const editRejectNotif = await db.notification.findFirst({
      where: {
        userId: people.userA.id,
        type: 'MODERATION',
        body: { contains: editRejectReason },
      },
    });
    expect(editRejectNotif).not.toBeNull();

    // --- Non-significant listing edit (ignored legacy priceMode) creates no EDIT submission ---
    const updatedMode = await updateListing(people.userA.actor, draft.id, { priceMode: 'SWAP' });
    expect(updatedMode.priceMode).toBe('FREE');
    expect(updatedMode.pendingEdit).toBeNull();
    expect((await getListing(people.userB.actor, draft.id)).priceMode).toBe('FREE');
    const pendingEditAfterMode = await db.moderationSubmission.count({
      where: { listingId: draft.id, decision: 'PENDING' },
    });
    expect(pendingEditAfterMode).toBe(0);

    // --- Forum topic EDIT minor + significant approve & reject path ---
    const longBody =
      'Bu ders notları dönem başından sonuna kadar düzenli olarak tutulmuştur ve tüm konular örnek sorularla birlikte açıklanmıştır. Laboratuvar föyleri de ektedir; eksik bulduğunuz yerleri yazabilirsiniz. yazimhatasi';
    const createdTopic = await createTopic(people.userA.actor, {
      categoryId: forumCategoryId,
      title: 'Eski Forum Konusu Başlığı',
      body: longBody,
    });
    const topicInitialSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: createdTopic.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(people.admin.actor, topicInitialSub.id, {
      expectedRevision: topicInitialSub.revision,
    });

    const approvedTopicRow = await db.forumTopic.findUniqueOrThrow({
      where: { id: createdTopic.id },
      select: { publishedAt: true },
    });
    expect(approvedTopicRow.publishedAt).not.toBeNull();
    const topicPublishedT1 = approvedTopicRow.publishedAt!;

    // Minor body edit (<= 20% and < 80 chars) applies directly
    const minorFixedBody = longBody.replace('yazimhatasi', 'yazım hatası');
    await updateTopic(people.userA.actor, createdTopic.id, { body: minorFixedBody });
    expect((await getTopic(people.userB.actor, createdTopic.id)).body).toBe(minorFixedBody);
    expect(
      await db.moderationSubmission.count({ where: { topicId: createdTopic.id, decision: 'PENDING' } }),
    ).toBe(0);

    // Significant title/body edit -> live version stays visible while EDIT waits for approval
    const newTopicBody =
      'Tamamen yenilenmiş dönem sonu özet notları ve çıkmış vize/final çözümleri eklendi. Her ünite için ayrı çalışma rehberi hazırlandı.';
    await updateTopic(people.userA.actor, createdTopic.id, {
      title: 'Yeni Forum Konusu Başlığı',
      body: newTopicBody,
    });

    // B and guest still see OLD title & body, and topic stays in forum list
    const topicViewB = await getTopic(people.userB.actor, createdTopic.id);
    expect(topicViewB.title).toBe('Eski Forum Konusu Başlığı');
    expect(topicViewB.body).toBe(minorFixedBody);
    expect((await getTopic(guest, createdTopic.id)).title).toBe('Eski Forum Konusu Başlığı');
    expect((await listTopics(people.userB.actor)).items.some((t) => t.id === createdTopic.id)).toBe(true);

    const topicEditSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: createdTopic.id, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    const topicEditDetail = await getModerationSubmission(people.moderator.actor, topicEditSub.id);
    expect(topicEditDetail.diff).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'title',
          before: 'Eski Forum Konusu Başlığı',
          after: 'Yeni Forum Konusu Başlığı',
        }),
      ]),
    );

    // Admin approves topic EDIT -> new title/body live, editedAt set, publishedAt unchanged
    await sleep(20);
    await approveSubmission(people.admin.actor, topicEditSub.id, {
      expectedRevision: topicEditSub.revision,
    });

    const topicAfterApproveB = await getTopic(people.userB.actor, createdTopic.id);
    expect(topicAfterApproveB.title).toBe('Yeni Forum Konusu Başlığı');
    expect(topicAfterApproveB.body).toBe(newTopicBody);
    expect(topicAfterApproveB.editedAt).not.toBeNull();
    const topicRowAfterApprove = await db.forumTopic.findUniqueOrThrow({
      where: { id: createdTopic.id },
      select: { publishedAt: true },
    });
    expect(topicRowAfterApprove.publishedAt?.getTime()).toBe(topicPublishedT1.getTime());

    // Another significant edit -> admin rejects -> live topic keeps Yeni Forum Konusu Başlığı
    await updateTopic(people.userA.actor, createdTopic.id, {
      title: 'Reddedilecek Forum Başlığı',
    });
    const topicRejectSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: createdTopic.id, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    const topicRejectReason = 'Başlık forum kurallarına uygun değil, lütfen düzeltin.';
    await rejectSubmission(people.admin.actor, topicRejectSub.id, {
      expectedRevision: topicRejectSub.revision,
      reason: topicRejectReason,
    });

    const topicAfterRejectB = await getTopic(people.userB.actor, createdTopic.id);
    expect(topicAfterRejectB.title).toBe('Yeni Forum Konusu Başlığı');
    expect(topicAfterRejectB.body).toBe(newTopicBody);
  });

  it('Scenario 5: enforces role guards (401/403), blocks body injection, and lets staff moderate their own content (owner decision 2026-12-17)', async () => {
    // Admin moderation API routes: anonymous -> 401, ordinary USER -> 403
    const endpoints: { route: RouteName; method: 'GET' | 'POST'; params?: Record<string, string>; body?: unknown }[] = [
      { route: 'admin/moderation/queue', method: 'GET' },
      { route: 'admin/moderation/submissions/[id]', method: 'GET', params: { id: 'sub_fake' } },
      {
        route: 'admin/moderation/submissions/[id]/approve',
        method: 'POST',
        params: { id: 'sub_fake' },
        body: { expectedRevision: 1 },
      },
      {
        route: 'admin/moderation/submissions/[id]/reject',
        method: 'POST',
        params: { id: 'sub_fake' },
        body: { expectedRevision: 1, reason: 'Yeterince uzun gerekçe metni.' },
      },
      {
        route: 'admin/moderation/remove',
        method: 'POST',
        body: { target: 'LISTING', id: 'listing_fake', reason: 'Yeterince uzun kaldırma gerekçesi.' },
      },
    ];

    for (const ep of endpoints) {
      const anonRes = await callRoute(ep.route, ep.method, null, { params: ep.params, body: ep.body });
      expect(anonRes.status).toBe(401);
      const userRes = await callRoute(ep.route, ep.method, people.userA.cookie, {
        params: ep.params,
        body: ep.body,
      });
      expect(userRes.status).toBe(403);
    }

    // Body injection on createListing / updateListing / createTopic / updateTopic -> 400 and DB unchanged
    const createListingInject = await callRoute('listings', 'POST', people.userA.cookie, {
      body: {
        title: 'Enjeksiyon Denemesi',
        description: 'Yeterince uzun açıklama metni.',
        moderationStatus: 'APPROVED',
        publishedAt: new Date().toISOString(),
        status: 'ACTIVE',
      },
    });
    expect(createListingInject.status).toBe(400);

    const draft = await createListing(people.userA.actor, {
      title: 'Güvenlik Testi İlanı',
      description: 'Bu ilan taslak olarak kalmalı.',
    });
    const updateListingInject = await callRoute('listings/[id]', 'PATCH', people.userA.cookie, {
      params: { id: draft.id },
      body: {
        title: 'Güncellenmiş Başlık',
        moderationStatus: 'APPROVED',
        publishedAt: new Date().toISOString(),
        status: 'ACTIVE',
      },
    });
    expect(updateListingInject.status).toBe(400);
    const unchangedListing = await db.listing.findUniqueOrThrow({
      where: { id: draft.id },
      select: { moderationStatus: true, status: true, publishedAt: true },
    });
    expect(unchangedListing).toEqual({ moderationStatus: 'DRAFT', status: 'DRAFT', publishedAt: null });

    const createTopicInject = await callRoute('forum/topics', 'POST', people.userA.cookie, {
      body: {
        categoryId: forumCategoryId,
        title: 'Enjeksiyon Konusu Başlığı',
        body: 'Bu konu gövdesi on karakterden uzundur.',
        moderationStatus: 'APPROVED',
        publishedAt: new Date().toISOString(),
        status: 'OPEN',
      },
    });
    expect(createTopicInject.status).toBe(400);

    const pendingTopic = await createTopic(people.userC.actor, {
      categoryId: forumCategoryId,
      title: 'Güvenlik Testi Forum Konusu',
      body: 'Bu konu inceleme beklerken değiştirilememeli.',
    });
    const updateTopicInject = await callRoute('forum/topics/[id]', 'PATCH', people.userC.cookie, {
      params: { id: pendingTopic.id },
      body: {
        title: 'Değişmeyecek Başlık',
        moderationStatus: 'APPROVED',
        publishedAt: new Date().toISOString(),
      },
    });
    expect(updateTopicInject.status).toBe(400);
    const unchangedTopic = await db.forumTopic.findUniqueOrThrow({
      where: { id: pendingTopic.id },
      select: { moderationStatus: true, publishedAt: true },
    });
    expect(unchangedTopic).toEqual({ moderationStatus: 'PENDING', publishedAt: null });

    // Owner decision (2026-12-17): staff may approve or reject their own listings and topics; the audit row records them as actor.
    const modListing = await createListing(people.moderator.actor, {
      title: 'Moderatör Kendi İlanı',
      description: 'Moderatör kendi ilanını onaylayabilmeli.',
    });
    await publishListing(people.moderator.actor, modListing.id);
    const modListingSub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: modListing.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(people.moderator.actor, modListingSub.id, { expectedRevision: modListingSub.revision });
    expect(
      await db.listing.findUniqueOrThrow({ where: { id: modListing.id }, select: { moderationStatus: true, moderatedById: true } }),
    ).toEqual({ moderationStatus: 'APPROVED', moderatedById: people.moderator.actor.userId });

    const modTopic = await createTopic(people.moderator.actor, {
      categoryId: forumCategoryId,
      title: 'Moderatör Kendi Forum Konusu',
      body: 'Moderatör kendi forum konusunu reddedebilmeli.',
    });
    const modTopicSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: modTopic.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await rejectSubmission(people.moderator.actor, modTopicSub.id, {
      expectedRevision: modTopicSub.revision,
      reason: 'Kendi konumu düzeltmek için reddediyorum.',
    });
    expect(
      await db.forumTopic.findUniqueOrThrow({ where: { id: modTopic.id }, select: { moderationStatus: true } }),
    ).toEqual({ moderationStatus: 'REJECTED' });

    // A regular member still cannot reach the decision endpoints.
    await expect(
      approveSubmission(people.userA.actor, modListingSub.id, { expectedRevision: modListingSub.revision }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('Scenario 6: removing a live listing hides it, masks favorites, keeps existing conversations readable, and blocks new messages/conversations/offers', async () => {
    const draft = await createListing(people.userA.actor, {
      title: `Kaldırılacak Kitap ${f.run}`,
      description: 'Yayındayken kaldırılacak örnek ders kitabı.',
      condition: 'GOOD',
      priceMode: 'FREE',
    });
    const img = await uploadListingImage(people.userA.actor, draft.id, await makePngBlob(90, 90, 210));
    await publishListing(people.userA.actor, draft.id);
    const sub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(people.admin.actor, sub.id, { expectedRevision: sub.revision });

    // B favorites listing, starts conversation, sends message
    await setFavorite(people.userB.actor, draft.id, true);
    const conv = await createOrGetConversation(people.userB.actor, draft.id);
    const firstMsg = await sendMessage(people.userB.actor, conv.id, {
      body: 'Merhaba, bu ders kitabı hâlâ uygun mu?',
      clientMessageId: randomUUID(),
    });

    // Admin removes listing via POST /api/admin/moderation/remove
    const removeRes = await callRoute('admin/moderation/remove', 'POST', people.admin.cookie, {
      body: {
        target: 'LISTING',
        id: draft.id,
        reason: 'Kampüs kurallarına aykırı içerik nedeniyle kaldırıldı.',
      },
    });
    expect(removeRes.status).toBe(200);

    // Search, detail, image -> absent / 404 for B and guest
    expect((await searchListings(people.userB.actor, { limit: 50 })).items.some((i) => i.id === draft.id)).toBe(false);
    expect((await searchListings(guest, { limit: 50 })).items.some((i) => i.id === draft.id)).toBe(false);
    await expect(getListing(people.userB.actor, draft.id)).rejects.toMatchObject({ status: 404 });
    await expect(getListing(guest, draft.id)).rejects.toMatchObject({ status: 404 });
    await expect(getListingImage(people.userB.actor, img.id)).rejects.toMatchObject({ status: 404 });
    await expect(getListingImage(guest, img.id)).rejects.toMatchObject({ status: 404 });

    // B's favorites returns ONLY { id, unavailable: true } with no metadata leak
    const favsB = await listFavorites(people.userB.actor);
    const favEntry = favsB.items.find((item) => item.id === draft.id);
    expect(favEntry).toEqual({ id: draft.id, unavailable: true });

    // Existing conversation remains readable by both A and B
    const convForA = await getConversation(people.userA.actor, conv.id);
    const convForB = await getConversation(people.userB.actor, conv.id);
    expect(convForA.messages.some((m) => m.id === firstMsg.id)).toBe(true);
    expect(convForB.messages.some((m) => m.id === firstMsg.id)).toBe(true);

    const msgsForA = await listMessages(people.userA.actor, conv.id);
    const msgsForB = await listMessages(people.userB.actor, conv.id);
    expect(msgsForA.items.some((m) => m.id === firstMsg.id)).toBe(true);
    expect(msgsForB.items.some((m) => m.id === firstMsg.id)).toBe(true);

    // Sending new messages returns 409 LISTING_UNAVAILABLE
    await expect(
      sendMessage(people.userB.actor, conv.id, { body: 'Yeni mesaj denemesi', clientMessageId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409, code: 'LISTING_UNAVAILABLE' });
    await expect(
      sendMessage(people.userA.actor, conv.id, { body: 'Satıcı yanıt denemesi', clientMessageId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409, code: 'LISTING_UNAVAILABLE' });

    // Offer on removed listing returns 409 LISTING_NOT_APPROVED
    await expect(
      createOffer(people.userB.actor, conv.id, { clientOfferId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409, code: 'LISTING_NOT_APPROVED' });

    // New conversation by user C returns 409 LISTING_NOT_APPROVED
    await expect(createOrGetConversation(people.userC.actor, draft.id)).rejects.toMatchObject({
      status: 409,
      code: 'LISTING_NOT_APPROVED',
    });
  });

  it('Scenario 7: forum topic full lifecycle — pending hidden, approve publishes, unmoderated replies + report + removal, reject & resubmit', async () => {
    const uniqueTerm = `astrofizik${f.run}`;
    const catsBefore = await listCategories(people.userB.actor);
    const countBefore = catsBefore.items.find((c) => c.id === forumCategoryId)?.topicCount ?? 0;

    // A creates topic -> PENDING
    const topic = await createTopic(people.userA.actor, {
      categoryId: forumCategoryId,
      title: `Kampüs ${uniqueTerm} Çalışma Grubu`,
      body: `Bu dönem ${uniqueTerm} dersine birlikte hazırlanmak isteyen arkadaşlar var mı?`,
    });
    expect(topic.moderationStatus).toBe('PENDING');

    // Absent from listTopics, category count, searchForum; B/guest getTopic -> 404; reply/follow/report -> 404
    expect((await listTopics(people.userB.actor, { category: forumCategorySlug })).items.some((t) => t.id === topic.id)).toBe(
      false,
    );
    expect((await listTopics(guest, { category: forumCategorySlug })).items.some((t) => t.id === topic.id)).toBe(false);

    const catsWhilePending = await listCategories(people.userB.actor);
    expect(catsWhilePending.items.find((c) => c.id === forumCategoryId)?.topicCount).toBe(countBefore);

    expect((await searchForum(people.userB.actor, { q: uniqueTerm })).items).toHaveLength(0);
    expect((await searchForum(guest, { q: uniqueTerm })).items).toHaveLength(0);

    await expect(getTopic(people.userB.actor, topic.id)).rejects.toMatchObject({ status: 404 });
    await expect(getTopic(guest, topic.id)).rejects.toMatchObject({ status: 404 });
    expect((await getTopic(people.userA.actor, topic.id)).moderationStatus).toBe('PENDING');

    // createPost fails even for author A (and C) -> 404; setFollow & createReport -> 404
    await expect(createPost(people.userA.actor, topic.id, { body: 'Kendi konuma yanıt denemesi' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(createPost(people.userC.actor, topic.id, { body: 'Başka üye yanıt denemesi' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(setFollow(people.userB.actor, topic.id, true)).rejects.toMatchObject({ status: 404 });
    await expect(
      createReport(people.userB.actor, { topicId: topic.id, reason: 'Onaysız konu şikâyet denemesi.' }),
    ).rejects.toMatchObject({ status: 404 });

    // Admin approves topic -> visible in list, category count increments, searchForum finds it
    const topicSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: topic.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(people.admin.actor, topicSub.id, { expectedRevision: topicSub.revision });

    expect((await listTopics(people.userB.actor, { category: forumCategorySlug })).items.some((t) => t.id === topic.id)).toBe(
      true,
    );
    expect((await listTopics(guest, { category: forumCategorySlug })).items.some((t) => t.id === topic.id)).toBe(true);

    const catsAfterApprove = await listCategories(people.userB.actor);
    expect(catsAfterApprove.items.find((c) => c.id === forumCategoryId)?.topicCount).toBe(countBefore + 1);

    expect((await searchForum(people.userB.actor, { q: uniqueTerm })).items.some((hit) => hit.topicId === topic.id)).toBe(
      true,
    );
    expect((await searchForum(guest, { q: uniqueTerm })).items.some((hit) => hit.topicId === topic.id)).toBe(true);

    // Replies work WITHOUT pre-approval, can be reported, and can be removed (FORUM_POST)
    const reply = await createPost(people.userB.actor, topic.id, {
      body: 'Ben de katılmak isterim, kütüphanede buluşabiliriz!',
    });
    const postsForGuest = await listPosts(guest, topic.id);
    expect(postsForGuest.items.some((p) => p.id === reply.id && p.state === 'VISIBLE')).toBe(true);

    const postReport = await createReport(people.userA.actor, {
      postId: reply.id,
      reason: 'Yanıtta topluluk kurallarına aykırı ifade var.',
    });
    expect(postReport.status).toBe('OPEN');

    const removedPost = await removeContent(people.admin.actor, {
      target: 'FORUM_POST',
      id: reply.id,
      reason: 'Forum kurallarına aykırı yanıt yayından kaldırıldı.',
    });
    expect(removedPost).toMatchObject({ ok: true, target: 'FORUM_POST', id: reply.id, status: 'HIDDEN' });
    const postsAfterRemove = await listPosts(guest, topic.id);
    expect(postsAfterRemove.items.find((p) => p.id === reply.id)?.state).toBe('HIDDEN');

    // Reject & resubmit path via POST /api/forum/topics/[id]/submit
    const topicToReject = await createTopic(people.userA.actor, {
      categoryId: forumCategoryId,
      title: `Reddedilecek Konu ${f.run}`,
      body: 'Bu konu önce reddedilecek sonra düzeltilip tekrar gönderilecek.',
    });
    const rejectSub = await db.moderationSubmission.findFirstOrThrow({
      where: { topicId: topicToReject.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    const topicRejectReason = 'Konu içeriği kategoriyle uyumlu değil, detay ekleyin.';
    await rejectSubmission(people.admin.actor, rejectSub.id, {
      expectedRevision: rejectSub.revision,
      reason: topicRejectReason,
    });

    const rejectedTopicView = await getTopic(people.userA.actor, topicToReject.id);
    expect(rejectedTopicView.moderationStatus).toBe('REJECTED');
    expect(rejectedTopicView.rejectionReason).toBe(topicRejectReason);

    await updateTopic(people.userA.actor, topicToReject.id, {
      body: 'Düzeltilmiş konu içeriği: ders programı ve kaynak kitap listesi eklendi.',
    });

    const resubmitRes = await callRoute('forum/topics/[id]/submit', 'POST', people.userA.cookie, {
      params: { id: topicToReject.id },
    });
    expect(resubmitRes.status).toBe(200);
    const resubmittedTopic = (await resubmitRes.json()) as { moderationStatus: string };
    expect(resubmittedTopic.moderationStatus).toBe('PENDING');

    const topicQueue = await listModerationQueue(people.moderator.actor, {
      target: 'FORUM_TOPIC',
      decision: 'PENDING',
    });
    const rev2Item = topicQueue.items.find((item) => item.targetId === topicToReject.id);
    expect(rev2Item).toBeDefined();
    expect(rev2Item?.revision).toBe(2);
  });

  it('Scenario 8: concurrent parallel approvals allow exactly one 200 and one 409 STALE_SUBMISSION with a single audit row', async () => {
    const draft = await createListing(people.userA.actor, {
      title: `Eşzamanlı Onay Kitabı ${f.run}`,
      description: 'İki moderatörün aynı anda onaylayacağı ders kitabı.',
      condition: 'GOOD',
      priceMode: 'FREE',
    });
    await publishListing(people.userA.actor, draft.id);
    const sub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });

    const outcomes = await Promise.allSettled([
      approveSubmission(people.moderator.actor, sub.id, { expectedRevision: sub.revision }),
      approveSubmission(people.moderator2.actor, sub.id, { expectedRevision: sub.revision }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    if (fulfilled[0]?.status === 'fulfilled') {
      expect(fulfilled[0].value).toMatchObject({ ok: true, decision: 'APPROVED', targetId: draft.id });
    }
    if (rejected[0]?.status === 'rejected') {
      expect(rejected[0].reason).toMatchObject({ status: 409, code: 'STALE_SUBMISSION' });
    }

    const auditRows = await db.auditLog.count({
      where: { universityId, targetId: draft.id, action: 'APPROVE_LISTING' },
    });
    expect(auditRows).toBe(1);

    const modActions = await db.moderationAction.count({
      where: { submissionId: sub.id, action: 'APPROVE_LISTING' },
    });
    expect(modActions).toBe(1);
  });

  it('getAdminStats returns accurate pendingListings, pendingTopics, last30Days, and openReportsByTarget counts', async () => {
    const [
      expectedPendingListings,
      expectedPendingTopics,
      expectedApproved30d,
      expectedRejected30d,
      expectedOpenPostReports,
    ] = await Promise.all([
      db.moderationSubmission.count({ where: { universityId, target: 'LISTING', decision: 'PENDING' } }),
      db.moderationSubmission.count({ where: { universityId, target: 'FORUM_TOPIC', decision: 'PENDING' } }),
      db.moderationSubmission.count({
        where: {
          universityId,
          decision: 'APPROVED',
          decidedAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
        },
      }),
      db.moderationSubmission.count({
        where: {
          universityId,
          decision: 'REJECTED',
          decidedAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
        },
      }),
      db.report.count({
        where: { universityId, status: { in: ['OPEN', 'IN_REVIEW'] }, postId: { not: null } },
      }),
    ]);

    // Staff now decide on their own listings (2026-12-17), so only one seeded listing is still pending here.
    expect(expectedPendingListings).toBeGreaterThanOrEqual(1);
    expect(expectedPendingTopics).toBeGreaterThanOrEqual(2);
    expect(expectedApproved30d).toBeGreaterThanOrEqual(6);
    expect(expectedRejected30d).toBeGreaterThanOrEqual(4);
    expect(expectedOpenPostReports).toBeGreaterThanOrEqual(1);

    const adminView = await getAdminStats(people.admin.actor);
    expect(adminView.scope).toBe('admin');
    expect(adminView.stats.pendingListings).toBe(expectedPendingListings);
    expect(adminView.stats.pendingTopics).toBe(expectedPendingTopics);
    expect(adminView.stats.last30Days).toEqual({
      approved: expectedApproved30d,
      rejected: expectedRejected30d,
    });
    expect(adminView.stats.openReportsByTarget).toEqual({
      listing: 0,
      forumTopic: 0,
      forumPost: expectedOpenPostReports,
      conversation: 0,
      user: 0,
    });

    const modView = await getAdminStats(people.moderator.actor);
    expect(modView.scope).toBe('moderator');
    expect(modView.stats.pendingListings).toBe(expectedPendingListings);
    expect(modView.stats.pendingTopics).toBe(expectedPendingTopics);
    expect(modView.stats.last30Days).toEqual(adminView.stats.last30Days);
    expect(modView.stats.openReportsByTarget).toEqual(adminView.stats.openReportsByTarget);
  });
});
