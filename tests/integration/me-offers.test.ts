import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { OwnOffersPageDTO } from '@/features/offers/contracts';
import { createSessionCookie } from '../helpers/admin-session';
import { approveListingForTest, createFactories } from '../helpers/factories';

const storageMocks = vi.hoisted(() => ({
  readStoredListingImage: vi.fn(async () => ({
    body: new ReadableStream(),
    mimeType: 'image/webp',
    sizeBytes: 10,
  })),
  storeListingImage: vi.fn(async () => {}),
  discardStoredListingImage: vi.fn(async () => {}),
  storeListingFile: vi.fn(async () => {}),
  readStoredListingFile: vi.fn(async () => ({
    body: new ReadableStream(),
    mimeType: 'application/pdf',
    sizeBytes: 10,
  })),
  discardStoredListingFile: vi.fn(async () => {}),
}));

vi.mock('@/lib/storage', () => storageMocks);

let currentHeaders = new Headers();
vi.mock('next/headers', () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined }),
}));

const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) {
  throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
}
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { createOrGetConversation } = await import('@/features/conversations/service');
const {
  acceptOffer,
  cancelOffer,
  createOffer,
  listOwnOffers,
  rejectOffer,
  withdrawOffer,
} = await import('@/features/offers/service');
const { removeContent } = await import('@/features/admin/moderation-queue');
const meOffersRoute = await import('@/app/api/me/offers/route');

const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';
const f = createFactories(db, 'meoff');
const run = randomUUID().slice(0, 8);

type TestActor = { id: string; actor: Actor; cookie: string };

let campusId: string;
let otherCampusId: string;
let previousDomainUniversityId: string | null = null;
let createdDomain = false;

let sellerA: TestActor;
let requesterB: TestActor;
let unrelatedC: TestActor;
let requesterD: TestActor;
let noProfileUser: { id: string; cookie: string };
let adminUser: { id: string; actor: Actor };
let otherCampusUser: { id: string; actor: Actor };

async function callMeOffers(
  query = '',
  cookie?: string,
): Promise<{ status: number; headers: Headers; body: unknown }> {
  const reqHeaders = new Headers();
  if (cookie) reqHeaders.set('cookie', cookie);
  currentHeaders = reqHeaders;
  const url = query
    ? `http://localhost:3000/api/me/offers?${query}`
    : 'http://localhost:3000/api/me/offers';
  const res = await meOffersRoute.GET(new Request(url, { headers: reqHeaders }));
  const body: unknown = await res.json();
  return { status: res.status, headers: res.headers, body };
}

beforeAll(async () => {
  const [u1, u2] = await Promise.all([
    f.university({ name: `Offers Test Campus ${run}` }),
    f.university({ name: `Other Test Campus ${run}` }),
  ]);
  campusId = u1.id;
  otherCampusId = u2.id;

  const existingDomain = await db.universityDomain.findUnique({
    where: { domain: CAMPUS_DOMAIN },
    select: { universityId: true },
  });
  if (existingDomain) {
    previousDomainUniversityId = existingDomain.universityId;
    await db.universityDomain.update({
      where: { domain: CAMPUS_DOMAIN },
      data: { universityId: campusId },
    });
  } else {
    await db.universityDomain.create({
      data: { universityId: campusId, domain: CAMPUS_DOMAIN },
    });
    createdDomain = true;
  }

  const [aRow, bRow, cRow, dRow, noProfRow, adminRow, otherRow] = await Promise.all([
    f.user({ universityId: campusId, displayName: 'A**** S****', role: 'USER' }),
    f.user({ universityId: campusId, displayName: 'B**** T****', role: 'USER' }),
    f.user({ universityId: campusId, displayName: 'C**** U****', role: 'USER' }),
    f.user({ universityId: campusId, displayName: 'D**** K****', role: 'USER' }),
    f.user({ displayName: 'P**** Y****', role: 'USER' }), // verified user WITHOUT profile
    f.user({ universityId: campusId, displayName: 'M**** A****', role: 'ADMIN' }),
    f.user({ universityId: otherCampusId, displayName: 'X**** Z****', role: 'USER' }),
  ]);

  await Promise.all([
    db.user.update({ where: { id: aRow.id }, data: { email: `seller-a-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({ where: { id: bRow.id }, data: { email: `req-b-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({ where: { id: cRow.id }, data: { email: `unrel-c-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({ where: { id: dRow.id }, data: { email: `req-d-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({
      where: { id: noProfRow.id },
      data: { email: `noprofile-${run}@${CAMPUS_DOMAIN}` },
    }),
    db.user.update({
      where: { id: adminRow.id },
      data: { email: `admin-${run}@${CAMPUS_DOMAIN}` },
    }),
    db.user.update({
      where: { id: otherRow.id },
      data: { email: `other-${run}@other.invalid` },
    }),
  ]);

  const [aCookie, bCookie, cCookie, dCookie, noProfCookie] = await Promise.all([
    createSessionCookie(db, aRow.id, SECRET),
    createSessionCookie(db, bRow.id, SECRET),
    createSessionCookie(db, cRow.id, SECRET),
    createSessionCookie(db, dRow.id, SECRET),
    createSessionCookie(db, noProfRow.id, SECRET),
  ]);

  sellerA = {
    id: aRow.id,
    actor: {
      id: aRow.id,
      userId: aRow.id,
      universityId: campusId,
      role: 'USER',
      displayName: 'A**** S****',
    },
    cookie: aCookie,
  };
  requesterB = {
    id: bRow.id,
    actor: {
      id: bRow.id,
      userId: bRow.id,
      universityId: campusId,
      role: 'USER',
      displayName: 'B**** T****',
    },
    cookie: bCookie,
  };
  unrelatedC = {
    id: cRow.id,
    actor: {
      id: cRow.id,
      userId: cRow.id,
      universityId: campusId,
      role: 'USER',
      displayName: 'C**** U****',
    },
    cookie: cCookie,
  };
  requesterD = {
    id: dRow.id,
    actor: {
      id: dRow.id,
      userId: dRow.id,
      universityId: campusId,
      role: 'USER',
      displayName: 'D**** K****',
    },
    cookie: dCookie,
  };
  noProfileUser = { id: noProfRow.id, cookie: noProfCookie };
  adminUser = {
    id: adminRow.id,
    actor: {
      id: adminRow.id,
      userId: adminRow.id,
      universityId: campusId,
      role: 'ADMIN',
      displayName: 'M**** A****',
    },
  };
  otherCampusUser = {
    id: otherRow.id,
    actor: {
      id: otherRow.id,
      userId: otherRow.id,
      universityId: otherCampusId,
      role: 'USER',
      displayName: 'X**** Z****',
    },
  };
});

afterAll(async () => {
  try {
    if (createdDomain) {
      await db.universityDomain.deleteMany({
        where: { domain: CAMPUS_DOMAIN, universityId: campusId },
      });
    } else if (previousDomainUniversityId) {
      await db.universityDomain.update({
        where: { domain: CAMPUS_DOMAIN },
        data: { universityId: previousDomainUniversityId },
      });
    }

    const userIds = [
      sellerA?.id,
      requesterB?.id,
      unrelatedC?.id,
      requesterD?.id,
      noProfileUser?.id,
      adminUser?.id,
      otherCampusUser?.id,
    ].filter((id): id is string => Boolean(id));

    if (userIds.length > 0) {
      await db.session.deleteMany({ where: { userId: { in: userIds } } });
      await db.userEvent.deleteMany({ where: { userId: { in: userIds } } });
      await db.userEventCounter.deleteMany({ where: { userId: { in: userIds } } });
    }

    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('GET /api/me/offers & listOwnOffers (§8 Taleplerim)', () => {
  it('rejects unauthenticated requests (401), verified users without profile (403), and invalid query params (400)', async () => {
    const unauth = await callMeOffers();
    expect(unauth.status).toBe(401);

    const noProfile = await callMeOffers('direction=incoming', noProfileUser.cookie);
    expect(noProfile.status).toBe(403);
    expect(noProfile.body).toMatchObject({ code: 'PROFILE_REQUIRED' });

    const badDirection = await callMeOffers('direction=invalid', sellerA.cookie);
    expect(badDirection.status).toBe(400);
    expect(badDirection.body).toMatchObject({ code: 'VALIDATION_ERROR' });

    const badCursor = await callMeOffers('direction=incoming&cursor=not-a-valid-cursor', sellerA.cookie);
    expect(badCursor.status).toBe(400);
    expect(badCursor.body).toMatchObject({ code: 'INVALID_CURSOR' });
  });

  it('enforces incoming/outgoing filtering, counts, tenant & member isolation, and cursor pagination', async () => {
    const listing1 = await f.listing({
      universityId: campusId,
      sellerId: sellerA.id,
      title: `Mukavemet I Kitabı ${run}`,
    });
    const listing2 = await f.listing({
      universityId: campusId,
      sellerId: sellerA.id,
      title: `Akışkanlar Mekaniği Notları ${run}`,
    });
    await approveListingForTest(db, listing1.id);
    await approveListingForTest(db, listing2.id);

    const convB1 = await createOrGetConversation(requesterB.actor, listing1.id);
    const offerB1 = await createOffer(requesterB.actor, convB1.id, { clientOfferId: randomUUID() });

    const convD1 = await createOrGetConversation(requesterD.actor, listing1.id);
    const offerD1 = await createOffer(requesterD.actor, convD1.id, { clientOfferId: randomUUID() });

    const convB2 = await createOrGetConversation(requesterB.actor, listing2.id);
    const offerB2 = await createOffer(requesterB.actor, convB2.id, { clientOfferId: randomUUID() });

    // Seller A sees 3 incoming offers (default direction = incoming) and 0 outgoing
    const aIncomingRes = await callMeOffers('', sellerA.cookie);
    expect(aIncomingRes.status).toBe(200);
    expect(aIncomingRes.headers.get('cache-control')).toBe('private, no-store');
    const aIncoming = aIncomingRes.body as OwnOffersPageDTO;
    expect(aIncoming.direction).toBe('incoming');
    expect(aIncoming.counts).toEqual({
      incoming: 3,
      outgoing: 0,
      incomingPending: 3,
      outgoingPending: 0,
    });
    expect(aIncoming.items.map((i) => i.id)).toEqual(
      expect.arrayContaining([offerB1.id, offerD1.id, offerB2.id]),
    );
    const aOfferB1 = aIncoming.items.find((i) => i.id === offerB1.id)!;
    expect(aOfferB1.counterparty).toMatchObject({
      userId: requesterB.id,
      displayName: 'B**** T****',
      photoUrl: null,
    });
    expect(aOfferB1.listing).toMatchObject({
      id: listing1.id,
      title: listing1.title,
      isAvailable: true,
    });
    expect(aOfferB1).toMatchObject({
      status: 'PENDING',
      canAccept: true,
      canReject: true,
      canWithdraw: false,
      canCancel: false,
    });

    // Cursor pagination with limit=1
    const page1Res = await callMeOffers('direction=incoming&limit=1', sellerA.cookie);
    expect(page1Res.status).toBe(200);
    const page1 = page1Res.body as OwnOffersPageDTO;
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).toBeTruthy();

    const page2Res = await callMeOffers(
      `direction=incoming&limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      sellerA.cookie,
    );
    expect(page2Res.status).toBe(200);
    const page2 = page2Res.body as OwnOffersPageDTO;
    expect(page2.items).toHaveLength(2);
    expect(page2.nextCursor).toBeNull();
    const paginatedIds = [...page1.items, ...page2.items].map((i) => i.id);
    expect(new Set(paginatedIds).size).toBe(3);

    // Requester B sees 0 incoming, 2 outgoing
    const bOutgoingRes = await callMeOffers('direction=outgoing', requesterB.cookie);
    expect(bOutgoingRes.status).toBe(200);
    const bOutgoing = bOutgoingRes.body as OwnOffersPageDTO;
    expect(bOutgoing.direction).toBe('outgoing');
    expect(bOutgoing.counts).toEqual({
      incoming: 0,
      outgoing: 2,
      incomingPending: 0,
      outgoingPending: 2,
    });
    expect(bOutgoing.items.map((i) => i.id)).toEqual(expect.arrayContaining([offerB1.id, offerB2.id]));
    const bItem1 = bOutgoing.items.find((i) => i.id === offerB1.id)!;
    expect(bItem1.counterparty).toMatchObject({
      userId: sellerA.id,
      displayName: 'A**** S****',
    });
    expect(bItem1).toMatchObject({
      canAccept: false,
      canReject: false,
      canWithdraw: true,
      canCancel: false,
    });

    // Unrelated member C on same campus sees 0 offers
    const cRes = await callMeOffers('direction=incoming', unrelatedC.cookie);
    expect(cRes.status).toBe(200);
    const cPage = cRes.body as OwnOffersPageDTO;
    expect(cPage.items).toHaveLength(0);
    expect(cPage.counts).toEqual({
      incoming: 0,
      outgoing: 0,
      incomingPending: 0,
      outgoingPending: 0,
    });

    // Cross-campus member on a different university sees 0 offers (even if queried as sellerA's userId on another campus)
    const otherIn = await listOwnOffers(otherCampusUser.actor, { direction: 'incoming' });
    const otherOut = await listOwnOffers(otherCampusUser.actor, { direction: 'outgoing' });
    expect(otherIn.items).toHaveLength(0);
    expect(otherOut.items).toHaveLength(0);
    expect(otherIn.counts).toEqual({
      incoming: 0,
      outgoing: 0,
      incomingPending: 0,
      outgoingPending: 0,
    });

    // Even a hypothetical cross-campus actor with sellerA's userId scoped to otherCampusId sees 0 rows
    const wrongTenantActor: Actor = { ...sellerA.actor, universityId: otherCampusId };
    const wrongTenantPage = await listOwnOffers(wrongTenantActor, { direction: 'incoming' });
    expect(wrongTenantPage.items).toHaveLength(0);
    expect(wrongTenantPage.counts).toEqual({
      incoming: 0,
      outgoing: 0,
      incomingPending: 0,
      outgoingPending: 0,
    });

    // Action flag transitions: accept (single ACCEPTED invariant), cancel, withdraw, reject
    // 1) A accepts offerB1 -> offerD1 is automatically REJECTED
    await acceptOffer(sellerA.actor, offerB1.id);

    const aAfterAccept = await listOwnOffers(sellerA.actor, { direction: 'incoming' });
    const acceptedForA = aAfterAccept.items.find((i) => i.id === offerB1.id)!;
    const autoRejectedForA = aAfterAccept.items.find((i) => i.id === offerD1.id)!;
    expect(acceptedForA).toMatchObject({
      status: 'ACCEPTED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: true,
    });
    expect(autoRejectedForA).toMatchObject({
      status: 'REJECTED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: false,
    });

    const bAfterAccept = await listOwnOffers(requesterB.actor, { direction: 'outgoing' });
    const acceptedForB = bAfterAccept.items.find((i) => i.id === offerB1.id)!;
    expect(acceptedForB).toMatchObject({
      status: 'ACCEPTED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: true,
    });

    const dAfterAccept = await listOwnOffers(requesterD.actor, { direction: 'outgoing' });
    const rejectedForD = dAfterAccept.items.find((i) => i.id === offerD1.id)!;
    expect(rejectedForD).toMatchObject({
      status: 'REJECTED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: false,
    });

    // 2) B cancels the accepted offerB1 -> CANCELED, all flags false
    await cancelOffer(requesterB.actor, offerB1.id);
    const bAfterCancel = await listOwnOffers(requesterB.actor, { direction: 'outgoing' });
    expect(bAfterCancel.items.find((i) => i.id === offerB1.id)).toMatchObject({
      status: 'CANCELED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: false,
    });

    // 3) B withdraws pending offerB2 -> WITHDRAWN, all flags false
    await withdrawOffer(requesterB.actor, offerB2.id);
    const bAfterWithdraw = await listOwnOffers(requesterB.actor, { direction: 'outgoing' });
    expect(bAfterWithdraw.items.find((i) => i.id === offerB2.id)).toMatchObject({
      status: 'WITHDRAWN',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: false,
    });

    // 4) D sends offer on listing2, A rejects -> REJECTED, all flags false
    const convD2 = await createOrGetConversation(requesterD.actor, listing2.id);
    const offerD2 = await createOffer(requesterD.actor, convD2.id, { clientOfferId: randomUUID() });
    await rejectOffer(sellerA.actor, offerD2.id);

    const aAfterReject = await listOwnOffers(sellerA.actor, { direction: 'incoming' });
    expect(aAfterReject.items.find((i) => i.id === offerD2.id)).toMatchObject({
      status: 'REJECTED',
      canAccept: false,
      canReject: false,
      canWithdraw: false,
      canCancel: false,
    });
    expect(aAfterReject.counts).toEqual({
      incoming: 4,
      outgoing: 0,
      incomingPending: 0,
      outgoingPending: 0,
    });
  });

  it('applies ADR-017 masking when an admin removes a listing: requester sees masked title, owner keeps title with canAccept=false', async () => {
    const listing3 = await f.listing({
      universityId: campusId,
      sellerId: sellerA.id,
      title: `Gizlenecek Çizim Takımı ${run}`,
    });
    await approveListingForTest(db, listing3.id);

    const convB3 = await createOrGetConversation(requesterB.actor, listing3.id);
    const offerB3 = await createOffer(requesterB.actor, convB3.id, { clientOfferId: randomUUID() });

    await removeContent(adminUser.actor, {
      target: 'LISTING',
      id: listing3.id,
      reason: 'Topluluk kurallarına aykırı olduğu için yayından kaldırıldı.',
    });

    // Requester B (non-owner) sees ADR-017 masked title and isAvailable=false
    const bRes = await callMeOffers('direction=outgoing', requesterB.cookie);
    expect(bRes.status).toBe(200);
    const bPage = bRes.body as OwnOffersPageDTO;
    const maskedItem = bPage.items.find((i) => i.id === offerB3.id)!;
    expect(maskedItem).toBeDefined();
    expect(maskedItem.listing).toMatchObject({
      id: listing3.id,
      title: 'Artık yayında değil',
      isAvailable: false,
      moderationStatus: 'REMOVED',
    });
    expect(maskedItem.canAccept).toBe(false);
    expect(maskedItem.canCancel).toBe(false);
    expect(maskedItem.canWithdraw).toBe(true);

    // Owner A still sees their own listing title, isAvailable=false, and canAccept=false
    const aRes = await callMeOffers('direction=incoming', sellerA.cookie);
    expect(aRes.status).toBe(200);
    const aPage = aRes.body as OwnOffersPageDTO;
    const ownerItem = aPage.items.find((i) => i.id === offerB3.id)!;
    expect(ownerItem).toBeDefined();
    expect(ownerItem.listing).toMatchObject({
      id: listing3.id,
      title: listing3.title,
      isAvailable: false,
      moderationStatus: 'REMOVED',
    });
    expect(ownerItem.canAccept).toBe(false);
    expect(ownerItem.canReject).toBe(true);
    expect(ownerItem.canCancel).toBe(false);
  });
});
