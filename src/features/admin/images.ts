import 'server-only';
import { writeAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import { createNotification } from '@/features/notifications/service';
import {
  listPendingImagesQuerySchema,
  reviewImageSchema,
  type ListPendingImagesQueryInput,
  type PendingImagePageDTO,
  type ReviewImageInput,
} from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

/**
 * Photo moderation queue (ADR-013): every uploaded listing photo starts PENDING and is shown to nobody but its
 * owner and moderators until a moderator approves it. Oldest first, so nothing waits forever.
 */
export async function listPendingImages(actor: Actor, input: ListPendingImagesQueryInput): Promise<PendingImagePageDTO> {
  assertModerator(actor);
  const { cursor, limit } = listPendingImagesQuerySchema.parse(input);
  const rows = await db.listingImage.findMany({
    where: {
      moderationStatus: 'PENDING',
      revisionState: 'LIVE',
      listing: { universityId: actor.universityId },
      ...keysetWhere(decodeCursor(cursor), 'asc'),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    select: {
      id: true,
      createdAt: true,
      listing: {
        select: {
          id: true,
          title: true,
          seller: { select: { id: true, name: true, profile: { select: { displayName: true } } } },
        },
      },
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    items: page.map((row) => ({
      id: row.id,
      imageUrl: `/api/images/${row.id}`,
      listing: { id: row.listing.id, title: row.listing.title },
      uploader: {
        id: row.listing.seller.id,
        displayName: row.listing.seller.profile?.displayName ?? row.listing.seller.name,
      },
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor,
  };
}

export async function countPendingImages(actor: Actor): Promise<number> {
  assertModerator(actor);
  const [listings, profiles] = await Promise.all([
    db.listingImage.count({
      where: { moderationStatus: 'PENDING', revisionState: 'LIVE', listing: { universityId: actor.universityId } },
    }),
    db.profile.count({ where: { photoId: { not: null }, photoStatus: 'PENDING', universityId: actor.universityId } }),
  ]);
  return listings + profiles;
}

/** Approve or reject one photo. Audited; a rejection notifies the owner with the reason. Re-reviewing is allowed. */
export async function reviewListingImage(actor: Actor, imageId: string, input: ReviewImageInput) {
  assertModerator(actor);
  const { decision, reason } = reviewImageSchema.parse(input);
  if (decision === 'REJECT' && (!reason || reason.length < 5)) {
    throw new AppError('REASON_REQUIRED', 'Reddetme gerekçesi en az 5 karakter olmalı.', 400);
  }
  return db.$transaction(async (tx) => {
    const image = await tx.listingImage.findFirst({
      where: { id: imageId, listing: { universityId: actor.universityId } },
      select: { id: true, moderationStatus: true, listing: { select: { id: true, title: true, sellerId: true } } },
    });
    if (!image) throw new AppError('NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    if (image.moderationStatus === status) return { id: image.id, moderationStatus: status };

    await tx.listingImage.update({
      where: { id: image.id },
      data: { moderationStatus: status, reviewedAt: new Date(), reviewedById: actor.userId },
    });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: decision === 'APPROVE' ? 'APPROVE_IMAGE' : 'REJECT_IMAGE',
      targetType: 'LISTING_IMAGE',
      targetId: image.id,
      reason: reason ?? null,
      meta: { listingId: image.listing.id, previousStatus: image.moderationStatus, status },
    });
    if (decision === 'REJECT') {
      await createNotification(tx, {
        userId: image.listing.sellerId,
        type: 'SYSTEM',
        title: 'Bir fotoğrafın onaylanmadı',
        body: `“${image.listing.title}” ilanındaki bir fotoğraf yayınlanmadı. Gerekçe: ${reason}`,
        href: `/ilan/${image.listing.id}/duzenle`,
      });
    }
    return { id: image.id, moderationStatus: status };
  });
}
