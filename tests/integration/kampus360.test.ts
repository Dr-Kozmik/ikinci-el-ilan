import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';

// Authorization tests must not depend on whether a developer's MinIO happens to be running.
vi.mock('@/lib/storage', () => ({
  readStoredListingImage: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'image/webp', sizeBytes: 10 })),
  storeListingImage: vi.fn(async () => {}), discardStoredListingImage: vi.fn(async () => {}),
  readStoredListingFile: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'application/pdf', sizeBytes: 10 })),
  storeListingFile: vi.fn(async () => {}), discardStoredListingFile: vi.fn(async () => {}),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { getListing, createListing, updateListing } = await import('@/features/listings/service');
const { getListingImage } = await import('@/features/listings/images');
const { searchListings } = await import('@/features/search/service');
const { listPendingImages, reviewListingImage } = await import('@/features/admin/images');
const { createOrGetConversation } = await import('@/features/conversations/service');
const { createOffer } = await import('@/features/offers/service');

const run = randomUUID().slice(0, 8);
let campus: string;
let owner: Actor;
let member: Actor;
let moderator: Actor;
let guest: GuestViewer;
let listingId: string;
let pendingImageId: string;
const userIds: string[] = [];

async function makeUser(name: string, role: 'USER' | 'MODERATOR' = 'USER'): Promise<Actor> {
  const user = await db.user.create({
    data: {
      name,
      role,
      email: `${run}-${role}-${name.length}-${randomUUID().slice(0, 4)}@example.invalid`,
      emailVerified: true,
      profile: { create: { universityId: campus, displayName: name, avatar: 'PENGUIN', emailVerifiedAt: new Date() } },
    },
    select: { id: true, role: true },
  });
  userIds.push(user.id);
  return { id: user.id, userId: user.id, universityId: campus, role: user.role, displayName: name } as Actor;
}

/** "Not hidden": the lookup passed authorization (storage itself is not running in this suite). */
async function expectReadable(viewer: Actor | GuestViewer, imageId: string) {
  const outcome = await getListingImage(viewer, imageId).then(() => null, (error: { code?: string }) => error);
  expect(outcome?.code).not.toBe('IMAGE_NOT_FOUND');
}

beforeAll(async () => {
  campus = (await db.university.create({ data: { slug: `k360-${run}`, name: 'Kampüs360 Test' } })).id;
  owner = await makeUser('S**** V****');
  member = await makeUser('A**** T****');
  moderator = await makeUser('M**** D****', 'MODERATOR');
  guest = { guest: true, universityId: campus, userId: null, role: 'GUEST' };
  const listing = await db.listing.create({
    data: {
      universityId: campus, sellerId: owner.userId, title: 'Lineer Cebir', description: 'Temiz, notsuz kitap.',
      condition: 'GOOD', priceMode: 'FREE', priceKurus: 0, status: 'ACTIVE',
      moderationStatus: 'APPROVED', publishedAt: new Date(),
      images: { create: { storageKey: `listings/${run}-pending.webp`, order: 0, mimeType: 'image/webp', sizeBytes: 10 } },
    },
    select: { id: true, images: { select: { id: true, moderationStatus: true } } },
  });
  listingId = listing.id;
  pendingImageId = listing.images[0].id;
  expect(listing.images[0].moderationStatus).toBe('PENDING');
});

afterAll(async () => {
  try {
    if (campus) {
      await db.listing.updateMany({ where: { universityId: campus }, data: { acceptedOfferId: null } });
      await db.offer.deleteMany({ where: { listing: { universityId: campus } } });
      await db.conversation.deleteMany({ where: { listing: { universityId: campus } } });
      await db.moderationSubmission.deleteMany({ where: { universityId: campus } });
      await db.listing.deleteMany({ where: { universityId: campus } });
      await db.notification.deleteMany({ where: { userId: { in: userIds } } });
      await db.auditLog.deleteMany({ where: { universityId: campus } }).catch(() => undefined);
    }
  } finally {
    await db.$disconnect();
  }
});

describe('photo moderation', () => {
  it('hides a pending photo from guests and other members, but not from the owner or moderators', async () => {
    await expect(getListingImage(guest, pendingImageId)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    await expect(getListingImage(member, pendingImageId)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    await expectReadable(owner, pendingImageId);
    await expectReadable(moderator, pendingImageId);

    expect((await getListing(member, listingId)).images).toHaveLength(0);
    expect((await getListing(guest, listingId)).images).toHaveLength(0);
    const own = await getListing(owner, listingId);
    expect(own.images).toEqual([expect.objectContaining({ id: pendingImageId, moderationStatus: 'PENDING' })]);
    const cards = await searchListings(member, { limit: 50 });
    expect(cards.items.find((card) => card.id === listingId)?.imageUrl).toBeNull();
  });

  it('lists pending photos for moderators only and makes approved photos public', async () => {
    await expect(listPendingImages(member, {})).rejects.toMatchObject({ status: 403 });
    const queue = await listPendingImages(moderator, {});
    expect(queue.items.map((item) => item.id)).toContain(pendingImageId);

    await expect(reviewListingImage(moderator, pendingImageId, { decision: 'REJECT' })).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    await reviewListingImage(moderator, pendingImageId, { decision: 'APPROVE' });
    await expectReadable(guest, pendingImageId);
    expect((await getListing(member, listingId)).images).toHaveLength(1);
    expect((await listPendingImages(moderator, {})).items.map((item) => item.id)).not.toContain(pendingImageId);
    expect(await db.auditLog.count({ where: { targetId: pendingImageId, action: 'APPROVE_IMAGE' } })).toBe(1);
  });

  it('rejecting a photo hides it again and tells the owner why', async () => {
    await reviewListingImage(moderator, pendingImageId, { decision: 'REJECT', reason: 'Kitapla ilgisiz fotoğraf' });
    await expect(getListingImage(member, pendingImageId)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    const notification = await db.notification.findFirst({ where: { userId: owner.userId, title: 'Bir fotoğrafın onaylanmadı' } });
    expect(notification?.body).toContain('Kitapla ilgisiz fotoğraf');
  });
});

describe('free academic sharing listings (no price or swap)', () => {
  it('ignores priceMode and priceKurus in request body and always stores FREE / 0', async () => {
    const draft = await createListing(owner, { title: 'Fizik I', priceMode: 'SWAP', priceKurus: 5000 });
    expect(draft.priceMode).toBe('FREE');
    expect(await db.listing.findUniqueOrThrow({ where: { id: draft.id }, select: { priceMode: true, priceKurus: true } })).toEqual({
      priceMode: 'FREE',
      priceKurus: 0,
    });
    const fixedIgnored = await createListing(owner, { title: 'Kimya I', priceMode: 'FIXED', priceKurus: 9900 });
    expect(fixedIgnored.priceMode).toBe('FREE');
    const updated = await updateListing(owner, draft.id, { priceMode: 'SWAP', priceKurus: 12000 });
    expect(updated.priceMode).toBe('FREE');
  });

  it('shows interested members to the owner with masked names and avatars, and the member their own request', async () => {
    const conversation = await createOrGetConversation(member, listingId);
    const request = await createOffer(member, conversation.id, { clientOfferId: randomUUID() });
    const ownerView = await getListing(owner, listingId);
    expect(ownerView.requests).toEqual([
      expect.objectContaining({ offerId: request.id, requesterName: 'A**** T****', requesterAvatar: 'PENGUIN', status: 'PENDING' }),
    ]);
    const memberView = await getListing(member, listingId);
    expect(memberView.requests).toEqual([]);
    expect(memberView.myRequest).toMatchObject({ offerId: request.id, status: 'PENDING' });
    expect(memberView.sellerName).toBe('S**** V****');
    expect(memberView.sellerAvatar).toBe('PENGUIN');
  });
});
