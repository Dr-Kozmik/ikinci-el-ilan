import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Listing, Prisma } from '@/generated/prisma/client';
import { isSignificantListingEdit } from '@/features/moderation/significance';
import { buildListingSnapshot, parseListingSnapshot } from '@/features/moderation/snapshots';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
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
import { approvedImageWhere, toListingImage } from './dto';
import { prepareListingImage } from './image-processing';
import {
  nextListingSubmissionRevision,
  notifyListingEditSubmitted,
  supersedePendingListingSubmissions,
} from './service';

function snapshotTextFields(current: Listing, openSnapshot: ReturnType<typeof parseListingSnapshot>) {
  if (openSnapshot) {
    return {
      title: openSnapshot.title,
      description: openSnapshot.description,
      category: openSnapshot.category,
      condition: openSnapshot.condition,
      courseId: openSnapshot.courseId,
      priceMode: openSnapshot.priceMode,
    };
  }
  return {
    title: current.title,
    description: current.description,
    category: current.category,
    condition: current.condition,
    courseId: current.courseId,
    priceMode: current.priceMode,
  };
}

async function createUpdatedInitialSubmission(
  tx: Prisma.TransactionClient,
  actor: Actor,
  current: Listing,
  now: Date,
) {
  await supersedePendingListingSubmissions(tx, current.id, now);
  const [revision, liveImages] = await Promise.all([
    nextListingSubmissionRevision(tx, current.id),
    tx.listingImage.findMany({
      where: { listingId: current.id, revisionState: 'LIVE' },
      orderBy: { order: 'asc' },
      select: { id: true },
    }),
  ]);
  await tx.moderationSubmission.create({
    data: {
      universityId: actor.universityId,
      target: 'LISTING',
      kind: 'INITIAL',
      listingId: current.id,
      authorId: actor.userId,
      revision,
      snapshot: buildListingSnapshot(
        {
          title: current.title,
          description: current.description,
          category: current.category,
          condition: current.condition,
          courseId: current.courseId,
          priceMode: current.priceMode,
        },
        { imageIds: liveImages.map((img) => img.id) },
      ),
      decision: 'PENDING',
      submittedAt: now,
    },
  });
}

async function createUpdatedEditSubmission(
  tx: Prisma.TransactionClient,
  actor: Actor,
  current: Listing,
  openSnapshot: ReturnType<typeof parseListingSnapshot>,
  now: Date,
) {
  const images = await tx.listingImage.findMany({
    where: { listingId: current.id },
    orderBy: { order: 'asc' },
    select: { id: true, revisionState: true },
  });
  const proposedImageIds = images.filter((img) => img.revisionState === 'PROPOSED').map((img) => img.id);
  const deletedImageIds = images.filter((img) => img.revisionState === 'PROPOSED_DELETE').map((img) => img.id);
  const effectiveIds = images.filter((img) => img.revisionState !== 'PROPOSED_DELETE').map((img) => img.id);

  await supersedePendingListingSubmissions(tx, current.id, now);
  const revision = await nextListingSubmissionRevision(tx, current.id);
  const submission = await tx.moderationSubmission.create({
    data: {
      universityId: actor.universityId,
      target: 'LISTING',
      kind: 'EDIT',
      listingId: current.id,
      authorId: actor.userId,
      revision,
      snapshot: buildListingSnapshot(snapshotTextFields(current, openSnapshot), {
        imageIds: effectiveIds,
        proposedImageIds,
        deletedImageIds,
      }),
      decision: 'PENDING',
      submittedAt: now,
    },
    select: { id: true },
  });

  if (proposedImageIds.length > 0 || deletedImageIds.length > 0) {
    await tx.listingImage.updateMany({
      where: {
        listingId: current.id,
        revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] },
      },
      data: { pendingSubmissionId: submission.id },
    });
  }

  return submission;
}

export async function uploadListingImage(actor: Actor, listingId: string, file: Blob): Promise<ListingImageDTO> {
  const id = marketplaceIdSchema.parse(listingId);
  await enforceRateLimit(RATE_LIMITS.listingImage, actor.userId);
  const listing = await db.listing.findFirst({
    where: ownedListingWhere(actor, id),
    select: {
      status: true,
      moderationStatus: true,
      _count: {
        select: {
          images: { where: { revisionState: { in: ['LIVE', 'PROPOSED'] } } },
        },
      },
    },
  });
  assertListingFound(listing);
  assertListingEditable(listing.status, listing.moderationStatus);
  assert(listing._count.images < maxListingImages, 'IMAGE_LIMIT', 'İlana en fazla 6 fotoğraf eklenebilir.', 409);
  if (listing.status === 'ACTIVE') await assertNoOpenOffers(db, id);

  const image = await prepareListingImage(file);
  const storageKey = `listings/${randomUUID()}.webp`;
  try {
    await storeListingImage(storageKey, image.bytes, image.mimeType);
    const row = await db.$transaction(async (tx) => {
      const current = await lockOwnedListing(tx, actor, id);
      assertListingEditable(current.status, current.moderationStatus);
      if (current.status === 'ACTIVE') await assertNoOpenOffers(tx, id);

      const [activeCount, orderAgg] = await Promise.all([
        tx.listingImage.count({
          where: { listingId: id, revisionState: { in: ['LIVE', 'PROPOSED'] } },
        }),
        tx.listingImage.aggregate({
          where: { listingId: id },
          _max: { order: true },
        }),
      ]);
      assert(activeCount < maxListingImages, 'IMAGE_LIMIT', 'İlana en fazla 6 fotoğraf eklenebilir.', 409);

      const isApproved = current.moderationStatus === 'APPROVED';
      const created = await tx.listingImage.create({
        data: {
          listingId: id,
          storageKey,
          order: (orderAgg._max.order ?? -1) + 1,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
          revisionState: isApproved ? 'PROPOSED' : 'LIVE',
        },
        select: { id: true, order: true, moderationStatus: true, revisionState: true },
      });

      const now = new Date();
      if (isApproved) {
        const openEdit = await tx.moderationSubmission.findFirst({
          where: { listingId: id, kind: 'EDIT', decision: 'PENDING' },
          select: { snapshot: true },
        });
        const openSnapshot = openEdit ? parseListingSnapshot(openEdit.snapshot) : null;
        const submission = await createUpdatedEditSubmission(tx, actor, current, openSnapshot, now);
        await notifyListingEditSubmitted(tx, actor, { id: current.id, title: current.title }, submission.id);
      } else if (current.moderationStatus === 'PENDING') {
        await createUpdatedInitialSubmission(tx, actor, current, now);
      }

      return created;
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
  const discardKey = await db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, id);
    assertListingEditable(listing.status, listing.moderationStatus);
    const image = await tx.listingImage.findFirst({
      where: { id: photoId, listingId: id },
      select: { id: true, storageKey: true, revisionState: true },
    });
    assert(image, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    if (listing.status === 'ACTIVE') await assertNoOpenOffers(tx, id);

    const now = new Date();

    if (listing.moderationStatus === 'APPROVED') {
      if (image.revisionState === 'PROPOSED_DELETE') {
        return null;
      }

      const openEdit = await tx.moderationSubmission.findFirst({
        where: { listingId: id, kind: 'EDIT', decision: 'PENDING' },
        select: { id: true, snapshot: true },
      });
      const openSnapshot = openEdit ? parseListingSnapshot(openEdit.snapshot) : null;

      if (image.revisionState === 'PROPOSED') {
        await tx.listingImage.delete({ where: { id: image.id } });
        const remainingPendingImages = await tx.listingImage.count({
          where: { listingId: id, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
        });
        const hasTextDiff = openSnapshot ? isSignificantListingEdit(listing, openSnapshot) : false;

        if (remainingPendingImages > 0 || hasTextDiff) {
          await createUpdatedEditSubmission(tx, actor, listing, openSnapshot, now);
        } else if (openEdit) {
          if (openSnapshot) {
            const currentMode = listing.priceMode === 'SWAP' ? 'SWAP' : 'FREE';
            const nextMode = openSnapshot.priceMode === 'SWAP' ? 'SWAP' : 'FREE';
            if (nextMode !== currentMode) {
              await tx.listing.update({
                where: { id: listing.id },
                data: { priceMode: nextMode, priceKurus: 0 },
              });
            }
          }
          await tx.moderationSubmission.update({
            where: { id: openEdit.id },
            data: { decision: 'WITHDRAWN', decidedAt: now },
          });
        }
        return image.storageKey;
      }

      // LIVE image on an APPROVED listing: keep live until moderator approves EDIT.
      await tx.listingImage.update({
        where: { id: image.id },
        data: { revisionState: 'PROPOSED_DELETE' },
      });
      const submission = await createUpdatedEditSubmission(tx, actor, listing, openSnapshot, now);
      await notifyListingEditSubmitted(tx, actor, { id: listing.id, title: listing.title }, submission.id);
      return null;
    }

    await tx.listingImage.delete({ where: { id: image.id } });
    if (listing.moderationStatus === 'PENDING') {
      await createUpdatedInitialSubmission(tx, actor, listing, now);
    }
    return image.storageKey;
  });

  if (discardKey) {
    await discardStoredListingImage(discardKey);
  }
}

/**
 * Photo bytes. Public/non-owner viewers may only read APPROVED photos with LIVE or PROPOSED_DELETE revision state
 * on listings visible to them. Owners and campus moderators may read all photos of eligible listings.
 * Everyone else receives 404 IMAGE_NOT_FOUND.
 */
export async function getListingImage(actor: Viewer, imageId: string) {
  const id = marketplaceIdSchema.parse(imageId);
  const member = isGuest(actor) ? null : actor;
  const image = await db.listingImage.findFirst({
    where: {
      id,
      OR: [
        { ...approvedImageWhere, listing: listingVisibleTo(actor) },
        ...(member ? [{ listing: { universityId: member.universityId, sellerId: member.userId } }] : []),
        ...(member && isModerator(member) ? [{ listing: { universityId: member.universityId } }] : []),
      ],
    },
    select: { storageKey: true, mimeType: true, sizeBytes: true },
  });
  assert(image, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
  return readStoredListingImage(image.storageKey, { mimeType: image.mimeType, sizeBytes: image.sizeBytes });
}
