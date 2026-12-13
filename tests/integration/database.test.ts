import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { allocateUserEventSequences, lockListing } from '@/lib/db';

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const run = randomUUID();
let universityId: string;
let sellerId: string;
let buyerId: string;

beforeAll(async () => {
  const setup = await db.$transaction(async (tx) => {
    const campus = await tx.university.create({ data: { name: 'Test kampüsü', slug: run } });
    const student = (suffix: string) => tx.user.create({
      data: { name: suffix, email: `${run}-${suffix}@example.invalid` },
    });
    return [campus.id, (await student('seller')).id, (await student('buyer')).id];
  });
  [universityId, sellerId, buyerId] = setup;
});

afterAll(async () => {
  try {
    if (universityId) {
      const scope = { listing: { universityId } };
      await db.$transaction([
        db.listing.updateMany({ where: { universityId }, data: { acceptedOfferId: null } }),
        db.offer.deleteMany({ where: scope }),
        db.conversation.deleteMany({ where: scope }),
        db.listing.deleteMany({ where: { universityId } }),
        db.university.delete({ where: { id: universityId } }),
        db.user.deleteMany({ where: { id: { in: [sellerId, buyerId] } } }),
      ]);
    }
  } finally {
    await db.$disconnect();
  }
});

function listing() {
  return db.listing.create({
    data: { universityId, sellerId, title: 'Ders kitabı', description: 'Örnek', condition: 'GOOD',
      priceMode: 'SWAP', priceKurus: 0, status: 'ACTIVE' },
  });
}

async function conversation() {
  const { id: listingId } = await listing();
  const { id: conversationId } = await db.conversation.create({
    data: { listingId, buyerId, members: { createMany: { data: [{ userId: sellerId }, { userId: buyerId }] } } },
  });
  return { listingId, conversationId };
}

it('rejects duplicate conversation and message keys while allowing a distinct sender key', async () => {
  const { listingId, conversationId } = await conversation();
  await expect(db.conversation.create({ data: { listingId, buyerId } })).rejects.toMatchObject({ code: 'P2002' });
  const message = { conversationId, senderId: buyerId, clientMessageId: 'retry-1', body: 'Merhaba' };
  await db.message.create({ data: message });
  await expect(db.message.create({ data: message })).rejects.toMatchObject({ code: 'P2002' });
  await db.message.create({ data: { ...message, senderId: sellerId } });
  expect(await db.message.count({ where: { conversationId } })).toBe(2);
});

it('enforces kuruş checks and keeps offer and read pointers inside their conversations', async () => {
  const first = await conversation();
  const second = await conversation();
  const offer = { ...first, proposerId: buyerId, recipientId: sellerId, clientOfferId: 'bid', amountKurus: 40000 };
  await expect(db.offer.create({ data: { ...offer, amountKurus: -1 } })).rejects.toThrow(/Offer_amount_nonnegative/);
  await expect(db.offer.create({ data: { ...offer, listingId: second.listingId } })).rejects.toMatchObject({ code: 'P2003' });
  const created = await db.offer.create({ data: offer });
  await expect(db.offer.create({ data: offer })).rejects.toMatchObject({ code: 'P2002' });
  await expect(db.listing.update({ where: { id: second.listingId }, data: { acceptedOfferId: created.id } }))
    .rejects.toMatchObject({ code: 'P2003' });
  const message = await db.message.create({
    data: { conversationId: second.conversationId, senderId: sellerId, clientMessageId: '1', body: 'Merhaba' },
  });
  await expect(db.conversationMember.update({
    where: { conversationId_userId: { conversationId: first.conversationId, userId: sellerId } },
    data: { lastReadMessageId: message.id },
  })).rejects.toMatchObject({ code: 'P2003' });
  // ADR-013: books carry no price; legacy priced modes are rejected.
  await expect(db.listing.update({ where: { id: first.listingId }, data: { priceKurus: 100 } }))
    .rejects.toThrow(/Listing_price_check/);
  await expect(db.listing.update({ where: { id: first.listingId }, data: { priceMode: 'FIXED' } }))
    .rejects.toThrow(/Listing_price_check/);
  await db.listing.update({ where: { id: first.listingId }, data: { priceMode: 'FREE', priceKurus: 0 } });
  // Handover timestamps only on an agreement
  await expect(db.offer.update({ where: { id: created.id }, data: { deliveredAt: new Date() } }))
    .rejects.toThrow(/Offer_delivery_on_agreement/);
});

it('allows exactly one competing acceptance per listing and frees the slot on cancellation', async () => {
  const target = await conversation();
  const createOffer = (clientOfferId: string) => db.offer.create({
    data: { ...target, proposerId: buyerId, recipientId: sellerId, clientOfferId, amountKurus: 40000 },
  });
  const offers = await Promise.all([createOffer('one'), createOffer('two')]);
  const accept = (id: string) => db.offer.update({ where: { id }, data: { status: 'ACCEPTED' } });
  const results = await Promise.allSettled(offers.map(({ id }) => accept(id)));
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { code: 'P2002' } });
  const winner = await db.offer.findFirstOrThrow({ where: { listingId: target.listingId, status: 'ACCEPTED' } });
  await db.offer.update({ where: { id: winner.id }, data: { status: 'CANCELED' } });
  await accept(offers.find(({ id }) => id !== winner.id)!.id);
});

it('holds the listing row lock until commit and reports missing listings', async () => {
  const { id } = await listing();
  await db.$transaction(async (tx) => {
    expect(await lockListing(tx, run)).toBe(false);
    expect(await lockListing(tx, id)).toBe(true);
    await expect(db.$queryRaw`SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE NOWAIT`)
      .rejects.toThrow(/55P03|could not obtain lock/);
  });
  expect(await db.$queryRaw`SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE NOWAIT`).toEqual([{ id }]);
});

it('allocates commit-ordered cursors across overlapping recipients and rolls back unused numbers', async () => {
  const recipients = [sellerId, buyerId];
  await expect(db.$transaction(async (tx) => {
    await allocateUserEventSequences(tx, recipients);
    throw new Error('abort fixture');
  })).rejects.toThrow('abort fixture');

  await Promise.all(Array.from({ length: 6 }, (_, index) => db.$transaction(async (tx) => {
    const order = index % 2 ? [buyerId, sellerId, buyerId] : recipients;
    const sequences = await allocateUserEventSequences(tx, order);
    for (const [userId, seq] of sequences) {
      await tx.userEvent.create({ data: { userId, seq, type: 'fixture', payload: { index } } });
    }
  })));
  const replay = (userId: string) => db.userEvent.findMany({
    where: { userId, seq: { gt: 2n } }, orderBy: { seq: 'asc' }, select: { seq: true, payload: true },
  });
  const [sellerEvents, buyerEvents] = await Promise.all(recipients.map(replay));
  expect(sellerEvents.map(({ seq }) => seq)).toEqual([3n, 4n, 5n, 6n]);
  expect(buyerEvents).toEqual(sellerEvents);
});
