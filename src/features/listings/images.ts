import 'server-only';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
import { isModerator } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingImage, readStoredListingImage, storeListingImage } from '@/lib/storage';
import {
  assertListingEditable,
  assertListingFound,
  assertNoOpenOffers,
  listingVisibleTo,
  lockOwnedListing,
  ownedListingWhere,
} from './access';
import { marketplaceIdSchema, maxListingImages, type ListingImageDTO } from './contracts';
import { toListingImage } from './dto';
import { prepareListingImage } from './image-processing';

export async function uploadListingImage(actor: Actor, listingId: string, file: Blob): Promise<ListingImageDTO> {
  const id = marketplaceIdSchema.parse(listingId);
  await enforceRateLimit(RATE_LIMITS.listingImage, actor.userId);
  const listing = await db.listing.findFirst({
    where: ownedListingWhere(actor, id),
    select: { status: true, _count: { select: { images: true } } },
  });
  assertListingFound(listing);
  assertListingEditable(listing.status);
  assert(listing._count.images < maxListingImages, 'IMAGE_LIMIT', 'İlana en fazla 6 fotoğraf eklenebilir.', 409);
  if (listing.status === 'ACTIVE') await assertNoOpenOffers(db, id);

  const image = await prepareListingImage(file);
  const storageKey = `listings/${randomUUID()}.webp`;
  try {
    await storeListingImage(storageKey, image.bytes, image.mimeType);
    const row = await db.$transaction(async (tx) => {
      const current = await lockOwnedListing(tx, actor, id);
      assertListingEditable(current.status);
      if (current.status === 'ACTIVE') await assertNoOpenOffers(tx, id);

      const { _count, _max } = await tx.listingImage.aggregate({
        where: { listingId: id },
        _count: { _all: true },
        _max: { order: true },
      });
      assert(_count._all < maxListingImages, 'IMAGE_LIMIT', 'İlana en fazla 6 fotoğraf eklenebilir.', 409);
      return tx.listingImage.create({
        data: {
          listingId: id,
          storageKey,
          order: (_max.order ?? -1) + 1,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
        },
        select: { id: true, order: true },
      });
    });
    return toListingImage(row);
  } catch (error) {
    // A lost commit response may leave the image registered.
    const registered = await db.listingImage.findUnique({
      where: { storageKey },
      select: { id: true },
    }).catch(() => undefined);
    if (registered === null) await discardStoredListingImage(storageKey);
    if (registered === undefined) {
      console.error(JSON.stringify({ level: 'error', event: 'listing_image_registration_unverified' }));
    }
    throw error;
  }
}

export async function deleteListingImage(actor: Actor, listingId: string, imageId: string): Promise<void> {
  const id = marketplaceIdSchema.parse(listingId);
  const photoId = marketplaceIdSchema.parse(imageId);
  const image = await db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, id);
    assertListingEditable(listing.status);
    const image = await tx.listingImage.findFirst({
      where: { id: photoId, listingId: id },
      select: { id: true, storageKey: true },
    });
    assert(image, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    if (listing.status === 'ACTIVE') await assertNoOpenOffers(tx, id);
    await tx.listingImage.delete({ where: { id: image.id } });
    return image;
  });
  await discardStoredListingImage(image.storageKey);
}

/**
 * Photo bytes. Approved photos follow listing visibility; a PENDING or REJECTED photo is served only to the listing
 * owner and to campus moderators reviewing it (ADR-013). Everyone else gets the same 404 as for a missing photo.
 */
export async function getListingImage(actor: Viewer, imageId: string) {
  const id = marketplaceIdSchema.parse(imageId);
  const member = isGuest(actor) ? null : actor;
  const image = await db.listingImage.findFirst({
    where: {
      id,
      OR: [
        { moderationStatus: 'APPROVED', listing: listingVisibleTo(actor) },
        ...(member ? [{ listing: { universityId: member.universityId, sellerId: member.userId } }] : []),
        ...(member && isModerator(member) ? [{ listing: { universityId: member.universityId } }] : []),
      ],
    },
    select: { storageKey: true, mimeType: true, sizeBytes: true },
  });
  assert(image, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
  return readStoredListingImage(image.storageKey, { mimeType: image.mimeType, sizeBytes: image.sizeBytes });
}
