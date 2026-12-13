import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { lockListing } from '@/lib/db';
import { assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';

/**
 * Listings a viewer may read. A guest (ADR-012) sees exactly what a member sees of OTHER people's listings
 * without an agreement: ACTIVE listings of the default campus. Nothing owned-only, no DRAFT/ARCHIVED/HIDDEN,
 * no RESERVED/SOLD (those are visible only to the parties of the accepted offer).
 */
export function listingVisibleTo(actor: Viewer): Prisma.ListingWhereInput {
  if (isGuest(actor)) return { universityId: actor.universityId, status: 'ACTIVE' };
  return {
    universityId: actor.universityId,
    OR: [
      { status: 'ACTIVE' },
      { sellerId: actor.userId },
      {
        status: { in: ['RESERVED', 'SOLD'] },
        acceptedOffer: {
          is: {
            status: 'ACCEPTED',
            OR: [{ proposerId: actor.userId }, { recipientId: actor.userId }],
          },
        },
      },
    ],
  };
}

export function assertListingFound<T>(listing: T): asserts listing is NonNullable<T> {
  assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
}

export function ownedListingWhere(actor: Actor, id: string) {
  return { id, universityId: actor.universityId, sellerId: actor.userId };
}

export async function lockOwnedListing(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const where = ownedListingWhere(actor, id);
  assertListingFound(await tx.listing.findFirst({ where, select: { id: true } }));
  assertListingFound(await lockListing(tx, id));
  const listing = await tx.listing.findFirst({ where });
  assertListingFound(listing);
  return listing;
}

export function assertListingEditable(status: string) {
  assert(status === 'DRAFT' || status === 'ACTIVE', 'LISTING_NOT_EDITABLE', 'Bu durumdaki ilan düzenlenemez.', 409);
}

export async function assertNoOpenOffers(tx: Prisma.TransactionClient, listingId: string) {
  const offer = await tx.offer.findFirst({
    where: { listingId, status: { in: ['PENDING', 'ACCEPTED'] } },
    select: { id: true },
  });
  assert(!offer, 'LISTING_HAS_OFFERS', 'Bekleyen talep veya anlaşma varken ilan değiştirilemez.', 409);
}
