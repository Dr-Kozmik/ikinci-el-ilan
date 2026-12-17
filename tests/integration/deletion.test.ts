import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFactories, createTestDb } from '../helpers/factories';
import { createSessionCookie } from '../helpers/admin-session';

// ADR-019: owner listing deletion (hard / soft / blocked) and "Sohbeti sil" (delete a conversation for me).
const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.DATABASE_URL = process.env.INTEGRATION_DATABASE_URL;

const storage = vi.hoisted(() => ({
  discardStoredListingImage: vi.fn<(key: string) => Promise<void>>(async () => {}),
  discardStoredListingFile: vi.fn<(key: string) => Promise<void>>(async () => {}),
}));
vi.mock('@/lib/storage', () => ({
  readStoredListingImage: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'image/webp', sizeBytes: 10 })),
  storeListingImage: vi.fn(async () => {}),
  readStoredListingFile: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'application/pdf', sizeBytes: 10 })),
  storeListingFile: vi.fn(async () => {}),
  ...storage,
}));

let currentHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: async () => currentHeaders, cookies: async () => ({ get: () => undefined }) }));

const testDb = createTestDb();
const f = createFactories(testDb);
const ORIGIN = 'http://localhost:3000';
const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';

type Actor = import('@/lib/permissions').Actor;
type Person = { id: string; cookie: string; actor: Actor };

const { db } = await import('@/lib/db');
const { deleteListing, getListing, listOwnListings, changeListingState } = await import('@/features/listings/service');
const { searchListings } = await import('@/features/search/service');
const { listFavorites, setFavorite } = await import('@/features/favorites/service');
const { listAdminListings, moderateAdminListing } = await import('@/features/admin/listings');
const { removeContent } = await import('@/features/admin/moderation-queue');
const {
  clearConversation,
  createOrGetConversation,
  getConversation,
  listConversations,
  listMessages,
  sendMessage,
} = await import('@/features/conversations/service');
const { acceptOffer, createOffer } = await import('@/features/offers/service');
const { listUserEvents } = await import('@/features/events/service');

let universityId: string;
const people = {} as Record<'owner' | 'buyer' | 'other' | 'moderator', Person>;

async function person(role: 'USER' | 'MODERATOR', label: string): Promise<Person> {
  const user = await f.user({ role, universityId, displayName: `T ${label}` });
  await testDb.user.update({ where: { id: user.id }, data: { email: `del-${f.run}-${label}@${CAMPUS_DOMAIN}` } });
  const cookie = await createSessionCookie(testDb, user.id, SECRET);
  return { id: user.id, cookie, actor: { id: user.id, userId: user.id, universityId, role, displayName: `T ${label}` } as Actor };
}

async function callRoute(
  route: string,
  method: 'GET' | 'DELETE',
  cookie: string,
  params: Record<string, string> = {},
): Promise<Response> {
  const mod = (await import(`@/app/api/${route}/route`)) as Record<
    string,
    (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>
  >;
  const headers = new Headers({ cookie, ...(method === 'DELETE' ? { origin: ORIGIN } : {}) });
  currentHeaders = headers;
  const path = route.replace('[id]', params.id ?? '');
  return mod[method](new Request(`${ORIGIN}/api/${path}`, { method, headers }), { params: Promise.resolve(params) });
}

function activeListing(title = `Statik ${randomUUID().slice(0, 6)}`) {
  return f.listing({ universityId, sellerId: people.owner.id, status: 'ACTIVE', title });
}

async function message(actor: Actor, conversationId: string, body: string) {
  return sendMessage(actor, conversationId, { body, clientMessageId: randomUUID() });
}

beforeAll(async () => {
  universityId = (await f.university()).id;
  await testDb.universityDomain.create({ data: { universityId, domain: CAMPUS_DOMAIN } });
  people.owner = await person('USER', 'owner');
  people.buyer = await person('USER', 'buyer');
  people.other = await person('USER', 'other');
  people.moderator = await person('MODERATOR', 'mod');
});

afterAll(async () => {
  try {
    await f.cleanup();
  } finally {
    await testDb.$disconnect();
    await db.$disconnect();
  }
});

describe('owner listing deletion', () => {
  it('hard deletes an unreferenced draft and discards its stored photo after commit', async () => {
    const draft = await f.listing({ universityId, sellerId: people.owner.id, status: 'DRAFT' });
    const key = `listings/${f.run}-draft.webp`;
    await testDb.listingImage.create({ data: { listingId: draft.id, storageKey: key, order: 0, mimeType: 'image/webp', sizeBytes: 10 } });
    storage.discardStoredListingImage.mockClear();

    await expect(deleteListing(people.owner.actor, draft.id)).resolves.toEqual({ deleted: true, mode: 'HARD' });
    expect(await testDb.listing.findUnique({ where: { id: draft.id } })).toBeNull();
    expect(storage.discardStoredListingImage).toHaveBeenCalledWith(key);
    expect(await testDb.auditLog.count({ where: { targetId: draft.id } })).toBe(0);
  });

  it('refuses other members and returns 404 (no disclosure)', async () => {
    const listing = await activeListing();
    await expect(deleteListing(people.other.actor, listing.id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteListing(people.moderator.actor, listing.id)).rejects.toMatchObject({ status: 404 });
  });

  it('soft deletes a listing with history: hidden everywhere, requests closed, storage discarded, audited', async () => {
    const listing = await activeListing('Silinecek Termodinamik');
    const imageKey = `listings/${f.run}-live.webp`;
    const fileKey = `files/${f.run}-notes.pdf`;
    await testDb.listingImage.create({
      data: { listingId: listing.id, storageKey: imageKey, order: 0, mimeType: 'image/webp', sizeBytes: 10, moderationStatus: 'APPROVED' },
    });
    await testDb.listingFile.create({
      data: { listingId: listing.id, storageKey: fileKey, originalName: 'not.pdf', mimeType: 'application/pdf', sizeBytes: 10, fileKind: 'PDF' },
    });
    const submission = await testDb.moderationSubmission.create({
      data: { universityId, target: 'LISTING', kind: 'EDIT', listingId: listing.id, authorId: people.owner.id, snapshot: {}, decision: 'PENDING' },
    });
    const conversation = await createOrGetConversation(people.buyer.actor, listing.id);
    await message(people.buyer.actor, conversation.id, 'Merhaba, kitap duruyor mu?');
    const offer = await createOffer(people.buyer.actor, conversation.id, { clientOfferId: randomUUID() });
    await setFavorite(people.other.actor, listing.id, true);
    await f.report({ universityId, reporterId: people.other.id, listingId: listing.id });

    const visibleBefore = await searchListings(people.other.actor, { limit: 50 });
    expect(visibleBefore.items.map((item) => item.id)).toContain(listing.id);
    const countsBefore = (await listOwnListings(people.owner.actor)).counts;

    storage.discardStoredListingImage.mockClear();
    storage.discardStoredListingFile.mockClear();
    await expect(deleteListing(people.owner.actor, listing.id)).resolves.toEqual({ deleted: true, mode: 'SOFT' });

    const row = await testDb.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row.status).toBe('DELETED');
    expect(row.deletedAt).toBeInstanceOf(Date);
    expect(row.title).toBe('Silinecek Termodinamik');
    expect(await testDb.listingImage.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await testDb.listingFile.count({ where: { listingId: listing.id } })).toBe(0);
    expect(storage.discardStoredListingImage).toHaveBeenCalledWith(imageKey);
    expect(storage.discardStoredListingFile).toHaveBeenCalledWith(fileKey);
    expect(await testDb.favorite.count({ where: { listingId: listing.id } })).toBe(0);
    expect((await testDb.offer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('REJECTED');
    expect((await testDb.moderationSubmission.findUniqueOrThrow({ where: { id: submission.id } })).decision).toBe('WITHDRAWN');
    const audit = await testDb.auditLog.findFirstOrThrow({ where: { targetId: listing.id, action: 'OWNER_DELETE_LISTING' } });
    expect(audit.actorId).toBe(people.owner.id);
    expect(audit.meta).toMatchObject({ previousStatus: 'ACTIVE', previousModerationStatus: 'APPROVED', rejectedOfferIds: [offer.id] });
    expect(await testDb.notification.count({ where: { userId: people.buyer.id, title: 'Talip olduğun ilan kaldırıldı' } })).toBe(1);

    // Gone for guests, members and the owner; kesfet, favorites and own lists no longer contain it.
    const guest = { guest: true as const, universityId, userId: null, role: 'GUEST' as const };
    for (const viewer of [guest, people.other.actor, people.buyer.actor, people.owner.actor]) {
      await expect(getListing(viewer, listing.id)).rejects.toMatchObject({ status: 404 });
    }
    expect((await searchListings(people.other.actor, { limit: 50 })).items.map((item) => item.id)).not.toContain(listing.id);
    expect((await listFavorites(people.other.actor)).items.map((item) => item.id)).not.toContain(listing.id);
    const own = await listOwnListings(people.owner.actor);
    expect(own.items.map((item) => item.id)).not.toContain(listing.id);
    expect(own.counts.live).toBe(countsBefore.live - 1);
    await expect(changeListingState(people.owner.actor, listing.id, { action: 'ARCHIVE' })).rejects.toMatchObject({ status: 404 });
    await expect(deleteListing(people.owner.actor, listing.id)).rejects.toMatchObject({ status: 404 });

    // Staff keep read-only access; moderation actions refuse to touch it.
    expect((await getListing(people.moderator.actor, listing.id)).status).toBe('DELETED');
    const adminPage = await listAdminListings(people.moderator.actor, { status: 'DELETED' });
    expect(adminPage.items.map((item) => item.id)).toContain(listing.id);
    await expect(
      moderateAdminListing(people.moderator.actor, listing.id, { action: 'HIDE', reason: 'Kurallara aykırı içerik' }),
    ).rejects.toMatchObject({ code: 'LISTING_DELETED' });
    await expect(
      removeContent(people.moderator.actor, { target: 'LISTING', id: listing.id, reason: 'Kurallara aykırı içerik' }),
    ).rejects.toMatchObject({ code: 'LISTING_DELETED' });
    expect(await testDb.report.count({ where: { listingId: listing.id } })).toBe(1);

    // The buyer keeps the conversation and its history, with the listing marked deleted; no new messages.
    const chat = await getConversation(people.buyer.actor, conversation.id);
    expect(chat.listing.status).toBe('DELETED');
    expect(chat.listing.title).toBe('Silinecek Termodinamik');
    expect(chat.messages).toHaveLength(1);
    await expect(message(people.buyer.actor, conversation.id, 'Hâlâ duruyor mu?')).rejects.toMatchObject({ code: 'LISTING_DELETED' });
  });

  it('blocks deletion during an agreement and allows it once the agreement is canceled', async () => {
    const listing = await activeListing();
    const conversation = await createOrGetConversation(people.buyer.actor, listing.id);
    const offer = await createOffer(people.buyer.actor, conversation.id, { clientOfferId: randomUUID() });
    await acceptOffer(people.owner.actor, offer.id);

    await expect(deleteListing(people.owner.actor, listing.id)).rejects.toMatchObject({
      status: 409,
      code: 'LISTING_IN_DELIVERY',
      message: 'Teslim süreci devam eden ilan silinemez; önce süreci tamamla ya da iptal et.',
    });
    await changeListingState(people.owner.actor, listing.id, { action: 'RESERVE' });
    await expect(deleteListing(people.owner.actor, listing.id)).rejects.toMatchObject({ code: 'LISTING_IN_DELIVERY' });
    expect((await testDb.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe('RESERVED');

    await changeListingState(people.owner.actor, listing.id, { action: 'REOPEN' });
    await expect(deleteListing(people.owner.actor, listing.id)).resolves.toEqual({ deleted: true, mode: 'SOFT' });
  });

  it('serves the owner through DELETE /api/listings/[id] with origin check', async () => {
    const draft = await f.listing({ universityId, sellerId: people.owner.id, status: 'DRAFT' });
    const response = await callRoute('listings/[id]', 'DELETE', people.owner.cookie, { id: draft.id });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, mode: 'HARD' });
  });
});

describe('conversation delete for me ("Sohbeti sil")', () => {
  it('hides the conversation for one member only and brings it back with only newer messages', async () => {
    const listing = await activeListing();
    const conversation = await createOrGetConversation(people.buyer.actor, listing.id);
    await message(people.buyer.actor, conversation.id, 'Birinci mesaj');
    await message(people.buyer.actor, conversation.id, 'İkinci mesaj');

    const before = (await listConversations(people.owner.actor)).items.find((item) => item.id === conversation.id);
    expect(before?.unreadCount).toBe(2);
    const unreadBefore = await (await callRoute('header-status', 'GET', people.owner.cookie)).json();
    expect(unreadBefore.unreadMessages).toBeGreaterThanOrEqual(2);
    expect(await testDb.notification.count({ where: { userId: people.owner.id, href: `/mesajlar/${conversation.id}`, readAt: null } })).toBe(2);

    await expect(clearConversation(people.other.actor, conversation.id)).rejects.toMatchObject({ status: 404 });

    const response = await callRoute('conversations/[id]', 'DELETE', people.owner.cookie, { id: conversation.id });
    expect(response.status).toBe(200);
    expect((await response.json()).conversationId).toBe(conversation.id);

    // Owner: gone from the inbox, no messages, unread counters and notifications reset.
    expect((await listConversations(people.owner.actor)).items.map((item) => item.id)).not.toContain(conversation.id);
    expect((await getConversation(people.owner.actor, conversation.id)).messages).toHaveLength(0);
    expect((await listMessages(people.owner.actor, conversation.id)).items).toHaveLength(0);
    const unreadAfter = await (await callRoute('header-status', 'GET', people.owner.cookie)).json();
    expect(unreadAfter.unreadMessages).toBe(unreadBefore.unreadMessages - 2);
    expect(await testDb.notification.count({ where: { userId: people.owner.id, href: `/mesajlar/${conversation.id}`, readAt: null } })).toBe(0);
    const events = await listUserEvents(people.owner.actor);
    expect(events.items.some((event) => event.type === 'conversation.cleared' && event.payload.conversationId === conversation.id)).toBe(true);

    // Buyer: unaffected, full history.
    const buyerView = (await listConversations(people.buyer.actor)).items.find((item) => item.id === conversation.id);
    expect(buyerView?.lastMessage?.body).toBe('İkinci mesaj');
    expect((await getConversation(people.buyer.actor, conversation.id)).messages).toHaveLength(2);

    // A new message brings it back for the owner with only the new message.
    await message(people.buyer.actor, conversation.id, 'Üçüncü mesaj');
    const back = (await listConversations(people.owner.actor)).items.find((item) => item.id === conversation.id);
    expect(back?.lastMessage?.body).toBe('Üçüncü mesaj');
    expect(back?.unreadCount).toBe(1);
    expect((await getConversation(people.owner.actor, conversation.id)).messages.map((m) => m.body)).toEqual(['Üçüncü mesaj']);
    expect((await listMessages(people.owner.actor, conversation.id)).items.map((m) => m.body)).toEqual(['Üçüncü mesaj']);
    expect((await getConversation(people.buyer.actor, conversation.id)).messages).toHaveLength(3);

    // The other side's own reply also re-shows it, and report-bound moderation still has every row.
    await clearConversation(people.owner.actor, conversation.id);
    await message(people.owner.actor, conversation.id, 'Sahibinden yanıt');
    expect((await listConversations(people.owner.actor)).items.map((item) => item.id)).toContain(conversation.id);
    expect((await getConversation(people.owner.actor, conversation.id)).messages.map((m) => m.body)).toEqual(['Sahibinden yanıt']);
    expect(await testDb.message.count({ where: { conversationId: conversation.id } })).toBe(4);
  });

  it('keeps an open interest request visible after clearing and re-shows the conversation for a new request', async () => {
    const listing = await activeListing();
    const conversation = await createOrGetConversation(people.other.actor, listing.id);
    const offer = await createOffer(people.other.actor, conversation.id, { clientOfferId: randomUUID() });
    await clearConversation(people.owner.actor, conversation.id);
    expect((await listConversations(people.owner.actor)).items.map((item) => item.id)).not.toContain(conversation.id);
    expect((await getConversation(people.owner.actor, conversation.id)).offers.map((o) => o.id)).toEqual([offer.id]);

    await clearConversation(people.other.actor, conversation.id);
    await testDb.offer.update({ where: { id: offer.id }, data: { status: 'WITHDRAWN' } });
    expect((await getConversation(people.other.actor, conversation.id)).offers).toHaveLength(0);
    await createOffer(people.other.actor, conversation.id, { clientOfferId: randomUUID() });
    expect((await listConversations(people.owner.actor)).items.map((item) => item.id)).toContain(conversation.id);
    expect((await listConversations(people.other.actor)).items.map((item) => item.id)).toContain(conversation.id);
  });
});
