import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { lockListing } from '@/lib/db';
import { assert } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';

/**
 * Single source of truth for publicly listed listings (search, explore, landing, public profiles):
 * only moderator-approved ACTIVE or RESERVED listings belong in public lists.
 */
export function publicListingListWhere(universityId: string): Prisma.ListingWhereInput {
  return {
    universityId,
    moderationStatus: 'APPROVED',
    status: { in: ['ACTIVE', 'RESERVED'] },
  };
}

/**
 * Single source of truth for publicly readable listing details (guests and non-owner members):
 * moderator-approved ACTIVE, RESERVED, or SOLD ("Tamamlandı") listings.
 */
export function publicListingDetailWhere(universityId: string): Prisma.ListingWhereInput {
  return {
    universityId,
    moderationStatus: 'APPROVED',
    status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
  };
}

/**
 * Listings a viewer may read by id.
 * - Guests see only publicly visible detail listings of the default campus.
 * - Campus staff (MODERATOR / ADMIN) may inspect any listing of their campus.
 * - Regular members see publicly visible detail listings plus their own listings in any status except DELETED.
 * - Owner-deleted listings (ADR-019) are visible to campus staff only (read-only history); everyone else gets 404.
 * Non-owner non-staff viewers trying to access unapproved or removed listings receive 404 (never 403).
 */
export function listingVisibleTo(actor: Viewer): Prisma.ListingWhereInput {
  if (isGuest(actor)) return publicListingDetailWhere(actor.universityId);
  if (isModerator(actor)) return { universityId: actor.universityId };
  return {
    universityId: actor.universityId,
    OR: [
      publicListingDetailWhere(actor.universityId),
      { sellerId: actor.userId, status: { not: 'DELETED' } },
    ],
  };
}

export function assertListingFound<T>(listing: T): asserts listing is NonNullable<T> {
  assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
}

/** The actor's own listing; owner-deleted listings (ADR-019) no longer exist for their owner (404). */
export function ownedListingWhere(actor: Actor, id: string): Prisma.ListingWhereInput {
  return { id, universityId: actor.universityId, sellerId: actor.userId, status: { not: 'DELETED' } };
}

export async function lockOwnedListing(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const where = ownedListingWhere(actor, id);
  assertListingFound(await tx.listing.findFirst({ where, select: { id: true } }));
  assertListingFound(await lockListing(tx, id));
  const listing = await tx.listing.findFirst({ where });
  assertListingFound(listing);
  return listing;
}

export function assertListingEditable(status: string, moderationStatus?: string) {
  assert(
    (status === 'DRAFT' || status === 'ACTIVE') && moderationStatus !== 'REMOVED',
    'LISTING_NOT_EDITABLE',
    'Bu durumdaki ilan düzenlenemez.',
    409,
  );
}

export function assertListingApproved(moderationStatus: string) {
  assert(
    moderationStatus === 'APPROVED',
    'LISTING_NOT_APPROVED',
    'Bu işlem yalnızca onaylı ilanlarda yapılabilir.',
    409,
  );
}

export async function assertNoOpenOffers(tx: Prisma.TransactionClient, listingId: string) {
  const offer = await tx.offer.findFirst({
    where: { listingId, status: { in: ['PENDING', 'ACCEPTED'] } },
    select: { id: true },
  });
  assert(!offer, 'LISTING_HAS_OFFERS', 'Bekleyen talep veya anlaşma varken ilan değiştirilemez.', 409);
}
