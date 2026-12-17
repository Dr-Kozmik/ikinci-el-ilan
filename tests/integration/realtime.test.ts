import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '@/lib/permissions';

const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) {
  throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
}
// Ensure @/lib/db connects to the isolated integration database before importing services.
process.env.DATABASE_URL = integrationUrl;
// Services call enforceRateLimit, whose HMAC keys need a 32+ char secret (CI does not provide one).
if ((process.env.BETTER_AUTH_SECRET ?? '').length < 32) {
  process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';
}

const { db } = await import('@/lib/db');
const { AppError } = await import('@/lib/errors');
const {
  createOrGetConversation,
  getConversation,
  listConversations,
  listMessages,
  markRead,
  sendMessage,
} = await import('@/features/conversations/service');
const {
  acceptOffer,
  counterOffer,
  createOffer,
  rejectOffer,
  withdrawOffer,
} = await import('@/features/offers/service');
const {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} = await import('@/features/notifications/service');
const { listUserEvents } = await import('@/features/events/service');
const { changeListingState, confirmListingDelivery } = await import('@/features/listings/service');
const { listBlocks, setBlock } = await import('@/features/moderation/service');
const { searchListings } = await import('@/features/search/service');

const run = randomUUID();
let universityId: string;
let otherUniversityId: string;
let seller: Actor;
let buyerA: Actor;
let buyerB: Actor;
let outsider: Actor;
let crossCampusUser: Actor;
const createdUserIds: string[] = [];

async function createCampusActor(
  campusId: string,
  suffix: string,
  displayName: string,
): Promise<Actor> {
  const user = await db.user.create({
    data: {
      name: displayName,
      email: `${run}-${suffix}@example.invalid`,
      emailVerified: true,
      profile: {
        create: {
          universityId: campusId,
          displayName,
          emailVerifiedAt: new Date(),
        },
      },
    },
    select: { id: true, role: true },
  });
  createdUserIds.push(user.id);
  return {
    id: user.id,
    userId: user.id,
    universityId: campusId,
    role: user.role,
    displayName,
  };
}

function createActiveListing(sellerId: string, title = 'Termodinamik II Ders Kitabı') {
  return db.listing.create({
    data: {
      universityId,
      sellerId,
      title,
      description: 'Temiz kullanılmış kampüs ders kitabı.',
      condition: 'GOOD',
      priceMode: 'FREE',
      priceKurus: 0,
      status: 'ACTIVE',
      moderationStatus: 'APPROVED',
      publishedAt: new Date(),
    },
  });
}

beforeAll(async () => {
  const [campus, otherCampus] = await Promise.all([
    db.university.create({ data: { name: 'Test Kampüsü', slug: `campus-${run}` } }),
    db.university.create({ data: { name: 'Diğer Kampüs', slug: `other-${run}` } }),
  ]);
  universityId = campus.id;
  otherUniversityId = otherCampus.id;

  [seller, buyerA, buyerB, outsider, crossCampusUser] = await Promise.all([
    createCampusActor(universityId, 'seller', 'Ayşe Satıcı'),
    createCampusActor(universityId, 'buyer-a', 'Mehmet Alıcı'),
    createCampusActor(universityId, 'buyer-b', 'Zeynep Alıcı'),
    createCampusActor(universityId, 'outsider', 'Can Dışarıda'),
    createCampusActor(otherUniversityId, 'cross', 'Deniz Diğer'),
  ]);
});

afterAll(async () => {
  try {
    const campusIds = [universityId, otherUniversityId].filter(Boolean);
    if (campusIds.length > 0) {
      await db.$transaction([
        db.listing.updateMany({
          where: { universityId: { in: campusIds } },
          data: { acceptedOfferId: null },
        }),
        db.offer.deleteMany({
          where: { listing: { universityId: { in: campusIds } } },
        }),
        db.conversation.deleteMany({
          where: { listing: { universityId: { in: campusIds } } },
        }),
        db.moderationSubmission.deleteMany({
          where: { universityId: { in: campusIds } },
        }),
        db.listing.deleteMany({
          where: { universityId: { in: campusIds } },
        }),
        db.user.deleteMany({
          where: { id: { in: createdUserIds } },
        }),
        db.university.deleteMany({
          where: { id: { in: campusIds } },
        }),
      ]);
    }
  } finally {
    await db.$disconnect();
  }
});

describe('realtime messaging, offers, notifications, and events integration', () => {
  it('enforces 404 for non-members and cross-campus users across conversations, messages, and offers', async () => {
    const listing = await createActiveListing(seller.userId, 'Lineer Cebir');
    const { id: conversationId } = await createOrGetConversation(buyerA, listing.id);

    // Buyer calling again gets the exact same conversation id
    expect(await createOrGetConversation(buyerA, listing.id)).toEqual({
      id: conversationId,
    });

    // Seller cannot start a conversation on own listing
    await expect(createOrGetConversation(seller, listing.id)).rejects.toMatchObject({
      status: 400,
      code: 'SELF_CONVERSATION',
    });

    const msg = await sendMessage(buyerA, conversationId, {
      body: 'Merhaba, kitap hala duruyor mu?',
      clientMessageId: randomUUID(),
    });
    const offer = await createOffer(buyerA, conversationId, {
      clientOfferId: randomUUID(),
    });

    for (const unauthorized of [outsider, crossCampusUser]) {
      await expect(getConversation(unauthorized, conversationId)).rejects.toMatchObject({
        status: 404,
      });
      await expect(listMessages(unauthorized, conversationId)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        sendMessage(unauthorized, conversationId, {
          body: 'İzinsiz mesaj',
          clientMessageId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(markRead(unauthorized, conversationId, msg.id)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        createOffer(unauthorized, conversationId, {
          clientOfferId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(acceptOffer(unauthorized, offer.id)).rejects.toMatchObject({
        status: 404,
      });
      await expect(rejectOffer(unauthorized, offer.id)).rejects.toMatchObject({
        status: 404,
      });
      await expect(withdrawOffer(unauthorized, offer.id)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        counterOffer(unauthorized, offer.id, {
          amountKurus: 42000,
          clientOfferId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 409, code: 'COUNTER_DISABLED' });
    }

    // Ensure listConversations never leaks private emails
    const sellerConvs = await listConversations(seller);
    const serialized = JSON.stringify(sellerConvs);
    expect(serialized).not.toContain('@example.invalid');
    expect(serialized).toContain('Mehmet Alıcı');
    const convSummary = sellerConvs.items.find((c) => c.id === conversationId);
    expect(convSummary?.unreadCount).toBe(1);

    await markRead(seller, conversationId, msg.id);
    const afterRead = await listConversations(seller);
    expect(afterRead.items.find((c) => c.id === conversationId)?.unreadCount).toBe(0);
  });

  it('deduplicates messages on duplicate clientMessageId without creating extra records', async () => {
    const listing = await createActiveListing(seller.userId, 'Diferansiyel Denklemler');
    const { id: conversationId } = await createOrGetConversation(buyerA, listing.id);
    const clientMessageId = randomUUID();

    const [first, second] = await Promise.all([
      sendMessage(buyerA, conversationId, {
        body: '   Kütüphane önünde saat 14:00 uygun mu?   ',
        clientMessageId,
      }),
      sendMessage(buyerA, conversationId, {
        body: '   Kütüphane önünde saat 14:00 uygun mu?   ',
        clientMessageId,
      }),
    ]);

    const third = await sendMessage(buyerA, conversationId, {
      body: 'Tekrar deneme',
      clientMessageId,
    });

    expect(second.id).toBe(first.id);
    expect(third.id).toBe(first.id);
    expect(first.body).toBe('Kütüphane önünde saat 14:00 uygun mu?');
    expect(await db.message.count({ where: { conversationId } })).toBe(1);
  });

  it('handles interest requests: no amount, no counters, one open request each, concurrent accept (one success, one 409)', async () => {
    const listing = await createActiveListing(seller.userId, 'Termodinamik II');
    const [convA, convB] = await Promise.all([
      createOrGetConversation(buyerA, listing.id),
      createOrGetConversation(buyerB, listing.id),
    ]);

    const requestA = await createOffer(buyerA, convA.id, { clientOfferId: randomUUID() });
    expect(requestA.status).toBe('PENDING');
    expect(requestA.amountKurus).toBe(0);
    expect(requestA.proposerId).toBe(buyerA.userId);
    expect(requestA.recipientId).toBe(seller.userId);

    // Asking twice returns the open request instead of creating another one
    const again = await createOffer(buyerA, convA.id, { clientOfferId: randomUUID() });
    expect(again.id).toBe(requestA.id);

    // The owner cannot request their own book; counters no longer exist
    await expect(createOffer(seller, convA.id, { clientOfferId: randomUUID() })).rejects.toMatchObject({ status: 403 });
    await expect(
      counterOffer(seller, requestA.id, { amountKurus: 45000, clientOfferId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409, code: 'COUNTER_DISABLED' });

    // Requester cannot accept or reject own request; owner cannot withdraw it
    await expect(acceptOffer(buyerA, requestA.id)).rejects.toMatchObject({ status: 403 });
    await expect(rejectOffer(buyerA, requestA.id)).rejects.toMatchObject({ status: 403 });
    await expect(withdrawOffer(seller, requestA.id)).rejects.toMatchObject({ status: 403 });

    const requestB = await createOffer(buyerB, convB.id, { clientOfferId: randomUUID() });

    const results = await Promise.allSettled([
      acceptOffer(seller, requestA.id),
      acceptOffer(seller, requestB.id),
    ]);
    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof acceptOffer>>> => r.status === 'fulfilled',
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(AppError);
    expect(rejected[0].reason).toMatchObject({ status: 409 });

    const winner = fulfilled[0].value;
    const loserId = winner.id === requestA.id ? requestB.id : requestA.id;
    const updatedListing = await db.listing.findUniqueOrThrow({
      where: { id: listing.id },
      select: { acceptedOfferId: true, status: true },
    });
    expect(updatedListing.acceptedOfferId).toBe(winner.id);
    expect(updatedListing.status).toBe('ACTIVE');
    expect((await db.offer.findUniqueOrThrow({ where: { id: loserId }, select: { status: true } })).status).toBe('REJECTED');
  });

  it('replays monotonic per-user event sequences and links notifications to conversations', async () => {
    const listing = await createActiveListing(seller.userId, 'Veri Yapıları');
    const { id: conversationId } = await createOrGetConversation(buyerB, listing.id);

    const beforeEvents = await listUserEvents(seller, { after: '0' });
    const startSeq = beforeEvents.lastSeq;

    await sendMessage(buyerB, conversationId, {
      body: 'İlk mesaj',
      clientMessageId: randomUUID(),
    });
    const offer = await createOffer(buyerB, conversationId, {
      clientOfferId: randomUUID(),
    });
    await withdrawOffer(buyerB, offer.id);

    const replayed = await listUserEvents(seller, { after: startSeq });
    expect(replayed.reset).toBe(false);
    expect(replayed.items.length).toBeGreaterThanOrEqual(5);

    // Strictly monotonic sequences
    const seqNumbers = replayed.items.map((e) => BigInt(e.seq));
    for (let i = 1; i < seqNumbers.length; i += 1) {
      expect(seqNumbers[i]).toBeGreaterThan(seqNumbers[i - 1]);
    }

    // Replaying after the second event skips the first two
    const midCursor = replayed.items[1].seq;
    const partialReplay = await listUserEvents(seller, { after: midCursor });
    expect(partialReplay.items.map((e) => e.seq)).toEqual(
      replayed.items.slice(2).map((e) => e.seq),
    );

    // Cursor beyond current lastSeq triggers reset
    const futureCursor = (BigInt(replayed.lastSeq) + 100n).toString();
    const stale = await listUserEvents(seller, { after: futureCursor });
    expect(stale.reset).toBe(true);
    expect(stale.items).toEqual([]);
    expect(stale.lastSeq).toBe(replayed.lastSeq);

    // Notifications link to /mesajlar/{conversationId} and support read / read-all
    const notifs = await listNotifications(seller, { limit: 10 });
    expect(notifs.unreadCount).toBeGreaterThan(0);
    const matchingNotif = notifs.items.find(
      (n) => n.href === `/mesajlar/${conversationId}` && n.readAt === null,
    );
    expect(matchingNotif).toBeDefined();

    if (matchingNotif) {
      const readOne = await markNotificationRead(seller, matchingNotif.id);
      expect(readOne.readAt).not.toBeNull();
    }

    const markAllResult = await markAllNotificationsRead(seller);
    expect(markAllResult.updatedCount).toBeGreaterThanOrEqual(0);
    const afterAll = await listNotifications(seller, { limit: 10 });
    expect(afterAll.unreadCount).toBe(0);
  });

  it('blocks new messages and offers both ways while retaining conversation history', async () => {
    const listing = await createActiveListing(seller.userId, 'Fizik I');
    const { id: conversationId } = await createOrGetConversation(buyerA, listing.id);

    await sendMessage(buyerA, conversationId, {
      body: 'Engelleme öncesi mesaj',
      clientMessageId: randomUUID(),
    });

    await db.block.create({
      data: { blockerId: seller.userId, blockedId: buyerA.userId },
    });

    try {
      await expect(
        sendMessage(buyerA, conversationId, {
          body: 'Engel sonrası',
          clientMessageId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 403, code: 'USER_BLOCKED' });

      await expect(
        sendMessage(seller, conversationId, {
          body: 'Engelleyen de gönderemez',
          clientMessageId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 403, code: 'USER_BLOCKED' });

      await expect(
        createOffer(buyerA, conversationId, {
          clientOfferId: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 403, code: 'USER_BLOCKED' });

      // History is still readable
      const detail = await getConversation(buyerA, conversationId);
      expect(detail.isBlocked).toBe(true);
      expect(detail.messages).toHaveLength(1);
    } finally {
      await db.block.deleteMany({
        where: { blockerId: seller.userId, blockedId: buyerA.userId },
      });
    }
  });

  it('emits listing.updated events to seller and conversation members and notifies accepted buyer on RESERVE, two-sided delivery', async () => {
    const listing = await createActiveListing(seller.userId, 'Akışkanlar Mekaniği');
    const [convA, convB] = await Promise.all([
      createOrGetConversation(buyerA, listing.id),
      createOrGetConversation(buyerB, listing.id),
    ]);

    const offerA = await createOffer(buyerA, convA.id, {
      clientOfferId: randomUUID(),
    });
    await acceptOffer(seller, offerA.id);

    const [sellerBefore, buyerABefore, buyerBBefore, outsiderBefore] = await Promise.all([
      listUserEvents(seller, { after: '0' }),
      listUserEvents(buyerA, { after: '0' }),
      listUserEvents(buyerB, { after: '0' }),
      listUserEvents(outsider, { after: '0' }),
    ]);

    // RESERVE -> seller, buyerA, buyerB receive listing.updated; buyerA gets notification
    await changeListingState(seller, listing.id, { action: 'RESERVE' });

    const [sellerAfterReserve, buyerAAfterReserve, buyerBAfterReserve, outsiderAfterReserve] =
      await Promise.all([
        listUserEvents(seller, { after: sellerBefore.lastSeq }),
        listUserEvents(buyerA, { after: buyerABefore.lastSeq }),
        listUserEvents(buyerB, { after: buyerBBefore.lastSeq }),
        listUserEvents(outsider, { after: outsiderBefore.lastSeq }),
      ]);

    expect(
      sellerAfterReserve.items.some(
        (e) =>
          e.type === 'listing.updated' &&
          e.payload.listingId === listing.id &&
          e.payload.status === 'RESERVED',
      ),
    ).toBe(true);
    expect(
      buyerAAfterReserve.items.some(
        (e) =>
          e.type === 'listing.updated' &&
          e.payload.listingId === listing.id &&
          e.payload.status === 'RESERVED',
      ),
    ).toBe(true);
    expect(
      buyerAAfterReserve.items.some(
        (e) =>
          e.type === 'notification.created' &&
          e.payload.notification.href === `/mesajlar/${convA.id}`,
      ),
    ).toBe(true);
    expect(
      buyerBAfterReserve.items.some(
        (e) =>
          e.type === 'listing.updated' &&
          e.payload.listingId === listing.id &&
          e.payload.status === 'RESERVED',
      ),
    ).toBe(true);
    expect(
      buyerBAfterReserve.items.some((e) => e.type === 'notification.created'),
    ).toBe(false);
    expect(outsiderAfterReserve.items).toHaveLength(0);

    // Manual SOLD is gone: handover needs both confirmations (ADR-013)
    await expect(changeListingState(seller, listing.id, { action: 'SOLD' })).rejects.toMatchObject({
      status: 409,
      code: 'DELIVERY_CONFIRMATION_REQUIRED',
    });
    // Wrong side, outsider, and the other buyer cannot confirm
    await expect(confirmListingDelivery(buyerA, listing.id, { action: 'DELIVERED' })).rejects.toMatchObject({ status: 403 });
    await expect(confirmListingDelivery(seller, listing.id, { action: 'RECEIVED' })).rejects.toMatchObject({ status: 403 });
    await expect(confirmListingDelivery(buyerB, listing.id, { action: 'RECEIVED' })).rejects.toMatchObject({ status: 404 });
    await expect(confirmListingDelivery(outsider, listing.id, { action: 'RECEIVED' })).rejects.toMatchObject({ status: 404 });

    const afterGiver = await confirmListingDelivery(seller, listing.id, { action: 'DELIVERED' });
    expect(afterGiver.status).toBe('RESERVED');
    expect(afterGiver.delivery).toMatchObject({ role: 'GIVER' });
    expect(afterGiver.delivery?.deliveredAt).not.toBeNull();
    expect(afterGiver.delivery?.receivedAt).toBeNull();
    // Idempotent
    expect((await confirmListingDelivery(seller, listing.id, { action: 'DELIVERED' })).status).toBe('RESERVED');

    const afterReceiver = await confirmListingDelivery(buyerA, listing.id, { action: 'RECEIVED' });
    expect(afterReceiver.status).toBe('SOLD');
    expect(afterReceiver.delivery).toMatchObject({ role: 'RECEIVER' });
    expect(afterReceiver.delivery?.receivedAt).not.toBeNull();

    const sellerAfterDelivery = await listUserEvents(seller, { after: sellerAfterReserve.lastSeq });
    expect(
      sellerAfterDelivery.items.some(
        (e) => e.type === 'listing.updated' && e.payload.listingId === listing.id && e.payload.status === 'SOLD',
      ),
    ).toBe(true);
    expect(
      sellerAfterDelivery.items.some(
        (e) => e.type === 'notification.created' && e.payload.notification.href === `/ilan/${listing.id}`,
      ),
    ).toBe(true);

    // REOPEN & ARCHIVE on a second listing emit listing.updated
    const listing2 = await createActiveListing(seller.userId, 'Mukavemet I');
    const conv2 = await createOrGetConversation(buyerA, listing2.id);
    const offer2 = await createOffer(buyerA, conv2.id, {
      clientOfferId: randomUUID(),
    });
    await acceptOffer(seller, offer2.id);
    await changeListingState(seller, listing2.id, { action: 'RESERVE' });
    const beforeReopen = await listUserEvents(buyerA, { after: '0' });

    await changeListingState(seller, listing2.id, { action: 'REOPEN' });
    const afterReopen = await listUserEvents(buyerA, { after: beforeReopen.lastSeq });
    expect(
      afterReopen.items.some(
        (e) =>
          e.type === 'listing.updated' &&
          e.payload.listingId === listing2.id &&
          e.payload.status === 'ACTIVE' &&
          e.payload.acceptedOfferId === null &&
          e.payload.canceledOfferId === offer2.id,
      ),
    ).toBe(true);

    await changeListingState(seller, listing2.id, { action: 'ARCHIVE' });
    const afterArchive = await listUserEvents(buyerA, { after: afterReopen.lastSeq });
    expect(
      afterArchive.items.some(
        (e) =>
          e.type === 'listing.updated' &&
          e.payload.listingId === listing2.id &&
          e.payload.status === 'ARCHIVED',
      ),
    ).toBe(true);
    expect(convB.id).toBeTruthy();
  });

  it('lists and removes blocked users without exposing emails', async () => {
    await setBlock(seller, buyerB.userId, true);
    try {
      const blocks = await listBlocks(seller);
      expect(blocks.items).toEqual([{ id: buyerB.userId, displayName: buyerB.displayName }]);
      expect(JSON.stringify(blocks)).not.toContain('@example.invalid');

      await setBlock(seller, buyerB.userId, false);
      const afterUnblock = await listBlocks(seller);
      expect(afterUnblock.items).toEqual([]);
    } finally {
      await db.block.deleteMany({
        where: { blockerId: seller.userId, blockedId: buyerB.userId },
      });
    }
  });

  it('finds a listing titled "Termodinamik II" when searching "termo 2" without a course link', async () => {
    const termoListing = await createActiveListing(seller.userId, 'Termodinamik II');
    const otherListing = await createActiveListing(seller.userId, 'Termodinamik I');

    const result = await searchListings(buyerA, { q: 'termo 2' });
    const ids = result.items.map((item) => item.id);
    expect(ids).toContain(termoListing.id);
    expect(ids).not.toContain(otherListing.id);
  });
});
