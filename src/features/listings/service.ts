import 'server-only';
import { z } from 'zod';
import type { Listing, Prisma } from '@/generated/prisma/client';
import { appendUserEvents, type PendingUserEvent } from '@/features/events/service';
import { prepareStaffModerationNotifications } from '@/features/moderation/notifications';
import { isSignificantListingEdit } from '@/features/moderation/significance';
import { buildListingSnapshot, parseListingSnapshot } from '@/features/moderation/snapshots';
import { createNotificationRecord } from '@/features/notifications/service';
import { db, lockListing } from '@/lib/db';
import { writeAudit } from '@/lib/audit';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingFile, discardStoredListingImage } from '@/lib/storage';
import { resolveMaterialType } from './categories';
import {
  decideListingDeletion,
  LISTING_IN_DELIVERY_MESSAGE,
  type ListingDeletionResultDTO,
} from './deletion-policy';
import {
  assertListingApproved,
  assertListingEditable,
  assertListingFound,
  assertNoOpenOffers,
  listingVisibleTo,
  lockOwnedListing,
} from './access';
import {
  LISTING_LIMITS,
  createListingSchema,
  listingDeliverySchema,
  listingStateSchema,
  marketplaceIdSchema,
  maxListingFiles,
  ownListingsSchema,
  submitListingSchema,
  updateListingSchema,
  type GuestListingDetailDTO,
  type ListingDetailDTO,
  type ListingMetadataDTO,
  type OwnListingCountsDTO,
  type OwnListingPageDTO,
  type OwnListingTab,
  type OwnListingsInput,
  type UpdateListingInput,
} from './contracts';
import {
  guestListingDetailSelect,
  listingDetailSelect,
  ownListingCardSelect,
  toGuestListingDetail,
  toListingDetail,
  toOwnListingCard,
} from './dto';
import { decodeListingCursor, encodeListingCursor } from './pagination';

const publishContentSchema = z.object({
  title: z
    .string({ error: `Başlık en az ${LISTING_LIMITS.titleMin} karakter olmalı.` })
    .trim()
    .min(LISTING_LIMITS.titleMin, `Başlık en az ${LISTING_LIMITS.titleMin} karakter olmalı.`)
    .max(LISTING_LIMITS.titleMax, `Başlık en fazla ${LISTING_LIMITS.titleMax} karakter olabilir.`),
  description: z
    .string({ error: `Açıklama en az ${LISTING_LIMITS.descriptionMin} karakter olmalı.` })
    .trim()
    .min(LISTING_LIMITS.descriptionMin, `Açıklama en az ${LISTING_LIMITS.descriptionMin} karakter olmalı.`)
    .max(LISTING_LIMITS.descriptionMax, `Açıklama en fazla ${LISTING_LIMITS.descriptionMax} karakter olabilir.`),
});

/** Kampüs360 listings carry no price or swap mode (ADR-018): server always writes FREE / 0. */
function listingChanges(input: UpdateListingInput, current?: Listing) {
  const category = input.category ?? current?.category ?? 'BOOK';
  const materialType = resolveMaterialType(
    category,
    input.materialType !== undefined ? input.materialType : current?.materialType,
  );
  const condition =
    materialType === 'DIGITAL' ? null : (input.condition ?? current?.condition ?? 'GOOD');
  const rightsConfirmedAt =
    materialType === 'PHYSICAL'
      ? null
      : input.rightsConfirmed === true
        ? (current?.rightsConfirmedAt ?? new Date())
        : input.rightsConfirmed === false
          ? null
          : (current?.rightsConfirmedAt ?? null);

  return {
    title: input.title ?? current?.title ?? '',
    description: input.description ?? current?.description ?? '',
    category,
    materialType,
    condition,
    courseId: input.courseId === undefined ? current?.courseId ?? null : input.courseId,
    rightsConfirmedAt,
    priceMode: 'FREE' as const,
    priceKurus: 0,
  };
}

function sameFieldValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

async function assertCampusCourse(tx: Prisma.TransactionClient, actor: Actor, courseId: string | null) {
  if (courseId === null) return;
  const course = await tx.course.findFirst({
    where: { id: courseId, universityId: actor.universityId },
    select: { id: true },
  });
  assert(course, 'COURSE_NOT_FOUND', 'Ders bulunamadı.', 404);
}

async function readDetail(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const row = await tx.listing.findFirst({
    where: { id, ...listingVisibleTo(actor) },
    select: listingDetailSelect(actor),
  });
  assertListingFound(row);
  return toListingDetail(row, actor);
}

export async function nextListingSubmissionRevision(
  tx: Prisma.TransactionClient,
  listingId: string,
): Promise<number> {
  const agg = await tx.moderationSubmission.aggregate({
    where: { listingId },
    _max: { revision: true },
  });
  return (agg._max.revision ?? 0) + 1;
}

export async function supersedePendingListingSubmissions(
  tx: Prisma.TransactionClient,
  listingId: string,
  decidedAt: Date,
): Promise<void> {
  await tx.moderationSubmission.updateMany({
    where: { listingId, decision: 'PENDING' },
    data: { decision: 'SUPERSEDED', decidedAt },
  });
}

export async function notifyListingEditSubmitted(
  tx: Prisma.TransactionClient,
  actor: Actor,
  listing: { id: string; title: string },
  submissionId: string,
): Promise<void> {
  const ownerNotification = await createNotificationRecord(tx, {
    userId: actor.userId,
    type: 'MODERATION',
    title: 'Düzenlemen incelemeye alındı',
    body: 'Düzenlemen yönetici onayı bekliyor. Onaylanana kadar ilanın mevcut haliyle yayında kalır.',
    href: `/ilan/${listing.id}`,
  });
  const staffEvents = await prepareStaffModerationNotifications(tx, {
    universityId: actor.universityId,
    excludeUserId: actor.userId,
    title: 'Onay bekleyen ilan düzenlemesi',
    body: `“${listing.title}” ilanında yapılan düzenleme yönetici onayı bekliyor.`,
    href: `/yonetim/onay/${submissionId}`,
  });
  await appendUserEvents(tx, [
    {
      userId: actor.userId,
      type: 'notification.created',
      payload: { notification: ownerNotification },
    },
    ...staffEvents,
  ]);
}

function ownListingTabWhere(tab: OwnListingTab): Prisma.ListingWhereInput {
  switch (tab) {
    case 'drafts':
      return { moderationStatus: 'DRAFT', status: { not: 'HIDDEN' } };
    case 'pending':
      return { moderationStatus: 'PENDING', status: { not: 'HIDDEN' } };
    case 'rejected':
      return { moderationStatus: 'REJECTED', status: { not: 'HIDDEN' } };
    case 'live':
      return { moderationStatus: 'APPROVED', status: 'ACTIVE' };
    case 'in_delivery':
      return { moderationStatus: 'APPROVED', status: 'RESERVED' };
    case 'done':
      return { moderationStatus: 'APPROVED', status: { in: ['SOLD', 'ARCHIVED'] } };
    case 'removed':
      return { OR: [{ moderationStatus: 'REMOVED' }, { status: 'HIDDEN' }] };
  }
}

export async function createListing(actor: Actor, input: unknown): Promise<ListingDetailDTO> {
  const data = listingChanges(createListingSchema.parse(input));
  await enforceRateLimit(RATE_LIMITS.listingCreate, actor.userId);
  return db.$transaction(async (tx) => {
    await assertCampusCourse(tx, actor, data.courseId);
    const listing = await tx.listing.create({
      data: {
        ...data,
        universityId: actor.universityId,
        sellerId: actor.userId,
        status: 'DRAFT',
        moderationStatus: 'DRAFT',
      },
      select: listingDetailSelect(actor),
    });
    return toListingDetail(listing, actor);
  });
}

export async function getListing(actor: Actor, id: string): Promise<ListingDetailDTO>;
export async function getListing(viewer: Viewer, id: string): Promise<ListingDetailDTO | GuestListingDetailDTO>;
export async function getListing(viewer: Viewer, id: string): Promise<ListingDetailDTO | GuestListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  if (isGuest(viewer)) return readGuestDetail(viewer, listingId);
  return readDetail(db, viewer, listingId);
}

async function readGuestDetail(viewer: Viewer, id: string): Promise<GuestListingDetailDTO> {
  const row = await db.listing.findFirst({
    where: { id, ...listingVisibleTo(viewer) },
    select: guestListingDetailSelect(),
  });
  assertListingFound(row);
  return toGuestListingDetail(row);
}

export async function updateListing(actor: Actor, id: string, input: unknown): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  const update = updateListingSchema.parse(input);

  return db.$transaction(async (tx) => {
    const current = await lockOwnedListing(tx, actor, listingId);
    assertListingEditable(current.status, current.moderationStatus);

    // Case 1: DRAFT or REJECTED — apply directly on the listing; user separately submits for review.
    if (current.moderationStatus === 'DRAFT' || current.moderationStatus === 'REJECTED') {
      const data = listingChanges(update, current);
      const hasChanges = Object.entries(data).some(
        ([key, value]) => !sameFieldValue(current[key as keyof typeof data], value),
      );
      if (!hasChanges) return readDetail(tx, actor, listingId);

      if (data.courseId !== current.courseId) await assertCampusCourse(tx, actor, data.courseId);
      const listing = await tx.listing.update({
        where: { id: listingId },
        data,
        select: listingDetailSelect(actor),
      });
      return toListingDetail(listing, actor);
    }

    // Case 2: PENDING (initial review) — apply directly on the listing and replace open INITIAL submission.
    if (current.moderationStatus === 'PENDING') {
      const data = listingChanges(update, current);
      const hasChanges = Object.entries(data).some(
        ([key, value]) => !sameFieldValue(current[key as keyof typeof data], value),
      );
      if (!hasChanges) return readDetail(tx, actor, listingId);

      publishContentSchema.parse(data);
      if (data.courseId !== current.courseId) await assertCampusCourse(tx, actor, data.courseId);

      const [liveImages, liveFiles] = await Promise.all([
        tx.listingImage.findMany({
          where: { listingId, revisionState: 'LIVE' },
          orderBy: { order: 'asc' },
          select: { id: true },
        }),
        tx.listingFile.findMany({
          where: { listingId, revisionState: 'LIVE' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        }),
      ]);

      if (data.materialType === 'DIGITAL') {
        assert(
          data.rightsConfirmedAt,
          'RIGHTS_CONFIRMATION_REQUIRED',
          'Dijital kaynak paylaşmak için telif ve paylaşım hakkı onayını işaretlemelisin.',
          400,
        );
        assert(
          liveFiles.length >= 1,
          'FILE_REQUIRED',
          'Dijital ilan göndermek için en az 1 dosya yüklemelisin.',
          400,
        );
        assert(
          liveFiles.length <= maxListingFiles,
          'FILE_LIMIT',
          'İlana en fazla 5 dosya eklenebilir.',
          409,
        );
      }

      await tx.listing.update({
        where: { id: listingId },
        data,
      });

      const now = new Date();
      await supersedePendingListingSubmissions(tx, listingId, now);
      const revision = await nextListingSubmissionRevision(tx, listingId);
      await tx.moderationSubmission.create({
        data: {
          universityId: actor.universityId,
          target: 'LISTING',
          kind: 'INITIAL',
          listingId,
          authorId: actor.userId,
          revision,
          snapshot: buildListingSnapshot(data, {
            imageIds: liveImages.map((img) => img.id),
            fileIds: liveFiles.map((file) => file.id),
          }),
          decision: 'PENDING',
          submittedAt: now,
        },
      });
      return readDetail(tx, actor, listingId);
    }

    // Case 3: APPROVED — live listing remains published; significant edits go to moderator review as EDIT submission.
    await assertNoOpenOffers(tx, listingId);

    const openEdit = await tx.moderationSubmission.findFirst({
      where: { listingId, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, snapshot: true },
    });
    const openSnapshot = openEdit ? parseListingSnapshot(openEdit.snapshot) : null;
    const base = openSnapshot
      ? {
          title: openSnapshot.title,
          description: openSnapshot.description,
          category: openSnapshot.category,
          materialType: openSnapshot.materialType,
          condition: openSnapshot.condition,
          courseId: openSnapshot.courseId,
          priceMode: 'FREE' as const,
        }
      : {
          title: current.title,
          description: current.description,
          category: current.category,
          materialType: current.materialType,
          condition: current.condition,
          courseId: current.courseId,
          priceMode: 'FREE' as const,
        };

    const mergedCategory = update.category ?? base.category;
    const mergedMaterialType = resolveMaterialType(
      mergedCategory,
      update.materialType !== undefined ? update.materialType : base.materialType,
    );
    const mergedCondition =
      mergedMaterialType === 'DIGITAL' ? null : (update.condition ?? base.condition ?? 'GOOD');
    const merged = {
      title: update.title ?? base.title,
      description: update.description ?? base.description,
      category: mergedCategory,
      materialType: mergedMaterialType,
      condition: mergedCondition,
      courseId: update.courseId === undefined ? base.courseId : update.courseId,
      priceMode: 'FREE' as const,
    };

    const nextRightsConfirmedAt =
      merged.materialType === 'PHYSICAL'
        ? null
        : update.rightsConfirmed === true
          ? (current.rightsConfirmedAt ?? new Date())
          : update.rightsConfirmed === false
            ? null
            : current.rightsConfirmedAt;
    const rightsChanged = !sameFieldValue(current.rightsConfirmedAt, nextRightsConfirmedAt);

    const changedFromBase =
      merged.title !== base.title ||
      merged.description !== base.description ||
      merged.category !== base.category ||
      merged.materialType !== base.materialType ||
      merged.condition !== base.condition ||
      merged.courseId !== base.courseId ||
      rightsChanged ||
      current.priceMode !== 'FREE';
    if (!changedFromBase) return readDetail(tx, actor, listingId);

    publishContentSchema.parse(merged);
    if (merged.courseId !== null && merged.courseId !== current.courseId) {
      await assertCampusCourse(tx, actor, merged.courseId);
    }

    const [images, files] = await Promise.all([
      tx.listingImage.findMany({
        where: { listingId },
        orderBy: { order: 'asc' },
        select: { id: true, revisionState: true },
      }),
      tx.listingFile.findMany({
        where: { listingId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, revisionState: true },
      }),
    ]);
    const proposedImageIds = images.filter((img) => img.revisionState === 'PROPOSED').map((img) => img.id);
    const deletedImageIds = images.filter((img) => img.revisionState === 'PROPOSED_DELETE').map((img) => img.id);
    const effectiveImageIds = images.filter((img) => img.revisionState !== 'PROPOSED_DELETE').map((img) => img.id);
    const hasPendingImageChanges = proposedImageIds.length > 0 || deletedImageIds.length > 0;

    const proposedFileIds = files.filter((file) => file.revisionState === 'PROPOSED').map((file) => file.id);
    const deletedFileIds = files.filter((file) => file.revisionState === 'PROPOSED_DELETE').map((file) => file.id);
    const effectiveFileIds = files.filter((file) => file.revisionState !== 'PROPOSED_DELETE').map((file) => file.id);
    const hasPendingFileChanges = proposedFileIds.length > 0 || deletedFileIds.length > 0;

    if (merged.materialType === 'DIGITAL') {
      assert(
        nextRightsConfirmedAt,
        'RIGHTS_CONFIRMATION_REQUIRED',
        'Dijital kaynak paylaşmak için telif ve paylaşım hakkı onayını işaretlemelisin.',
        400,
      );
      assert(
        effectiveFileIds.length >= 1,
        'FILE_REQUIRED',
        'Dijital ilan göndermek için en az 1 dosya yüklemelisin.',
        400,
      );
    }

    const significantText = isSignificantListingEdit(current, merged);

    if (!significantText && !hasPendingImageChanges && !hasPendingFileChanges) {
      const now = new Date();
      if (openEdit) {
        await tx.moderationSubmission.update({
          where: { id: openEdit.id },
          data: { decision: 'WITHDRAWN', decidedAt: now },
        });
      }
      if (rightsChanged || current.priceMode !== 'FREE') {
        await tx.listing.update({
          where: { id: listingId },
          data: {
            ...(rightsChanged ? { rightsConfirmedAt: nextRightsConfirmedAt } : {}),
            ...(current.priceMode !== 'FREE' ? { priceMode: 'FREE', priceKurus: 0 } : {}),
          },
        });
      }
      return readDetail(tx, actor, listingId);
    }

    // Record non-significant rights confirmation timestamp if an APPROVED digital listing lacked one.
    if (
      merged.materialType === 'DIGITAL' &&
      update.rightsConfirmed === true &&
      !current.rightsConfirmedAt &&
      nextRightsConfirmedAt
    ) {
      await tx.listing.update({
        where: { id: listingId },
        data: { rightsConfirmedAt: nextRightsConfirmedAt },
      });
    }

    // Live Listing content columns are intentionally NOT modified here.
    const now = new Date();
    await supersedePendingListingSubmissions(tx, listingId, now);
    const revision = await nextListingSubmissionRevision(tx, listingId);
    const submission = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'LISTING',
        kind: 'EDIT',
        listingId,
        authorId: actor.userId,
        revision,
        snapshot: buildListingSnapshot(merged, {
          imageIds: effectiveImageIds,
          proposedImageIds,
          deletedImageIds,
          fileIds: effectiveFileIds,
          proposedFileIds,
          deletedFileIds,
        }),
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });

    if (hasPendingImageChanges) {
      await tx.listingImage.updateMany({
        where: { listingId, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
        data: { pendingSubmissionId: submission.id },
      });
    }
    if (hasPendingFileChanges) {
      await tx.listingFile.updateMany({
        where: { listingId, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
        data: { pendingSubmissionId: submission.id },
      });
    }

    await notifyListingEditSubmitted(tx, actor, { id: current.id, title: current.title }, submission.id);
    return readDetail(tx, actor, listingId);
  });
}

/**
 * Owner deletion (ADR-019). Every own listing state can be deleted except one with an agreement in progress.
 * Unreferenced listings (plain drafts) are deleted; listings with conversations, requests, reports or moderation
 * submissions become DELETED: hidden from everyone but campus staff, pending requests rejected, favorites
 * removed, photos and files removed from storage, title kept so existing chats keep their context.
 */
export async function deleteListing(actor: Actor, id: string): Promise<ListingDeletionResultDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  await enforceRateLimit(RATE_LIMITS.listingDelete, actor.userId);
  const { mode, images, files } = await db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);
    const [conversations, offers, reports, submissions] = await Promise.all([
      tx.conversation.count({ where: { listingId } }),
      tx.offer.count({ where: { listingId } }),
      tx.report.count({ where: { listingId } }),
      tx.moderationSubmission.count({ where: { listingId } }),
    ]);
    const decision = decideListingDeletion({
      status: listing.status,
      acceptedOfferId: listing.acceptedOfferId,
      conversations,
      offers,
      reports,
      submissions,
    });
    if (decision === 'BLOCKED') throw new AppError('LISTING_IN_DELIVERY', LISTING_IN_DELIVERY_MESSAGE, 409);

    if (decision === 'HARD') {
      const removed = await tx.listing.delete({
        where: { id: listingId },
        select: {
          images: { select: { storageKey: true } },
          files: { select: { storageKey: true } },
        },
      });
      return { mode: 'HARD' as const, ...removed };
    }

    return { mode: 'SOFT' as const, ...(await softDeleteListing(tx, actor, listing)) };
  });
  await Promise.all([
    ...images.map(({ storageKey }) => discardStoredListingImage(storageKey)),
    ...files.map(({ storageKey }) => discardStoredListingFile(storageKey)),
  ]);
  return { deleted: true, mode };
}

async function softDeleteListing(
  tx: Prisma.TransactionClient,
  actor: Actor,
  listing: Listing,
): Promise<{ images: { storageKey: string }[]; files: { storageKey: string }[] }> {
  const listingId = listing.id;
  const now = new Date();

  // Open interest requests end the way an owner rejection ends them (OfferStatus PENDING -> REJECTED).
  const pendingOffers = await tx.offer.findMany({
    where: { listingId, status: 'PENDING' },
    select: { id: true },
  });
  if (pendingOffers.length > 0) {
    await tx.offer.updateMany({
      where: { id: { in: pendingOffers.map((offer) => offer.id) }, status: 'PENDING' },
      data: { status: 'REJECTED' },
    });
  }
  const rejectedOffers = pendingOffers.length
    ? await tx.offer.findMany({
        where: { id: { in: pendingOffers.map((offer) => offer.id) } },
        select: {
          id: true,
          listingId: true,
          conversationId: true,
          proposerId: true,
          recipientId: true,
          amountKurus: true,
          clientOfferId: true,
          previousOfferId: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      })
    : [];

  await tx.moderationSubmission.updateMany({
    where: { listingId, decision: 'PENDING' },
    data: { decision: 'WITHDRAWN', decidedAt: now },
  });
  const favorites = await tx.favorite.deleteMany({ where: { listingId } });

  const [images, files] = await Promise.all([
    tx.listingImage.findMany({ where: { listingId }, select: { storageKey: true } }),
    tx.listingFile.findMany({ where: { listingId }, select: { storageKey: true } }),
  ]);
  await tx.listingImage.deleteMany({ where: { listingId } });
  await tx.listingFile.deleteMany({ where: { listingId } });

  await tx.listing.update({
    where: { id: listingId },
    data: { status: 'DELETED', deletedAt: now },
  });

  await writeAudit(tx, {
    universityId: actor.universityId,
    actorId: actor.userId,
    action: 'OWNER_DELETE_LISTING',
    targetType: 'LISTING',
    targetId: listingId,
    meta: {
      previousStatus: listing.status,
      previousModerationStatus: listing.moderationStatus,
      rejectedOfferIds: rejectedOffers.map((offer) => offer.id),
      removedFavorites: favorites.count,
      removedImages: images.length,
      removedFiles: files.length,
    },
  });

  const members = await tx.conversationMember.findMany({
    where: { conversation: { listingId } },
    select: { userId: true },
  });
  const recipientIds = [...new Set([listing.sellerId, ...members.map((member) => member.userId)])];
  const pendingEvents: PendingUserEvent[] = recipientIds.map((userId) => ({
    userId,
    type: 'listing.updated',
    payload: { listingId, status: 'DELETED', acceptedOfferId: listing.acceptedOfferId },
  }));
  for (const offer of rejectedOffers) {
    const dto = {
      ...offer,
      createdAt: offer.createdAt.toISOString(),
      updatedAt: offer.updatedAt.toISOString(),
    };
    for (const userId of new Set([offer.proposerId, offer.recipientId])) {
      pendingEvents.push({
        userId,
        type: 'offer.updated',
        payload: { conversationId: offer.conversationId, listingId, offer: dto, listingStatus: 'DELETED' },
      });
    }
    if (offer.proposerId !== listing.sellerId) {
      const notification = await createNotificationRecord(tx, {
        userId: offer.proposerId,
        type: 'OFFER',
        title: 'Talip olduğun ilan kaldırıldı',
        body: `${listing.title} ilanı sahibi tarafından kaldırıldı. Mesaj geçmişin korunur.`,
        href: `/mesajlar/${offer.conversationId}`,
      });
      pendingEvents.push({ userId: offer.proposerId, type: 'notification.created', payload: { notification } });
    }
  }
  await appendUserEvents(tx, pendingEvents);

  return { images, files };
}

/**
 * Submit a DRAFT or REJECTED listing for mandatory moderator approval ("Onaya gönder").
 * Idempotent when already PENDING.
 */
export async function publishListing(actor: Actor, id: string, rawInput?: unknown): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  const input = submitListingSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);

    if (listing.moderationStatus === 'PENDING') {
      return readDetail(tx, actor, listingId);
    }
    if (listing.moderationStatus === 'REMOVED') {
      throw new AppError('LISTING_REMOVED', 'Yayından kaldırılan ilan tekrar onaya gönderilemez.', 409);
    }
    if (listing.moderationStatus === 'APPROVED') {
      throw new AppError('LISTING_ALREADY_APPROVED', 'Bu ilan zaten onaylanmış ve yayında.', 409);
    }

    assert(
      (listing.moderationStatus === 'DRAFT' || listing.moderationStatus === 'REJECTED') &&
        (listing.status === 'DRAFT' || listing.status === 'ACTIVE'),
      'LISTING_NOT_SUBMITTABLE',
      'Bu durumdaki ilan onaya gönderilemez.',
      409,
    );

    publishContentSchema.parse(listing);

    const now = new Date();
    const [liveImages, liveFiles] = await Promise.all([
      tx.listingImage.findMany({
        where: { listingId: listing.id, revisionState: 'LIVE' },
        orderBy: { order: 'asc' },
        select: { id: true },
      }),
      tx.listingFile.findMany({
        where: { listingId: listing.id, revisionState: 'LIVE' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      }),
    ]);

    let rightsConfirmedAt: Date | null = null;
    if (listing.materialType === 'DIGITAL') {
      rightsConfirmedAt = listing.rightsConfirmedAt ?? (input?.rightsConfirmed === true ? now : null);
      if (!rightsConfirmedAt) {
        throw new AppError(
          'RIGHTS_CONFIRMATION_REQUIRED',
          'Dijital kaynak paylaşmak için telif ve paylaşım hakkı onayını işaretlemelisin.',
          400,
        );
      }
      assert(
        liveFiles.length >= 1,
        'FILE_REQUIRED',
        'Dijital ilan göndermek için en az 1 dosya yüklemelisin.',
        400,
      );
      assert(
        liveFiles.length <= maxListingFiles,
        'FILE_LIMIT',
        'İlana en fazla 5 dosya eklenebilir.',
        409,
      );
    }

    await supersedePendingListingSubmissions(tx, listing.id, now);
    const revision = await nextListingSubmissionRevision(tx, listing.id);

    await tx.listing.update({
      where: { id: listing.id },
      data: {
        status: 'ACTIVE',
        moderationStatus: 'PENDING',
        submittedAt: now,
        rejectionReason: null,
        priceMode: 'FREE',
        priceKurus: 0,
        ...(rightsConfirmedAt ? { rightsConfirmedAt } : {}),
      },
    });

    const submission = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'LISTING',
        kind: 'INITIAL',
        listingId: listing.id,
        authorId: actor.userId,
        revision,
        snapshot: buildListingSnapshot(
          {
            title: listing.title,
            description: listing.description,
            category: listing.category,
            materialType: listing.materialType,
            condition: listing.condition,
            courseId: listing.courseId,
            priceMode: 'FREE',
          },
          {
            imageIds: liveImages.map((img) => img.id),
            fileIds: liveFiles.map((file) => file.id),
          },
        ),
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });

    const ownerNotification = await createNotificationRecord(tx, {
      userId: actor.userId,
      type: 'MODERATION',
      title: 'İlanın incelemeye alındı',
      body: 'İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.',
      href: '/profil/ilanlarim',
    });
    const staffEvents = await prepareStaffModerationNotifications(tx, {
      universityId: actor.universityId,
      excludeUserId: actor.userId,
      title: 'Onay bekleyen yeni ilan',
      body: `“${listing.title}” ilanı yönetici onayı bekliyor.`,
      href: `/yonetim/onay/${submission.id}`,
    });
    await appendUserEvents(tx, [
      {
        userId: actor.userId,
        type: 'notification.created',
        payload: { notification: ownerNotification },
      },
      ...staffEvents,
    ]);

    return readDetail(tx, actor, listing.id);
  });
}

export async function changeListingState(actor: Actor, id: string, input: unknown): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  const { action } = listingStateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);
    assertListingApproved(listing.moderationStatus);
    if (listing.materialType === 'DIGITAL' && (action === 'RESERVE' || action === 'SOLD')) {
      throw new AppError(
        'DIGITAL_LISTING_NO_HANDOVER',
        'Dijital kaynaklarda ayırma veya fiziksel teslim işlemi yapılmaz.',
        409,
      );
    }

    const data: Prisma.ListingUncheckedUpdateInput = {};
    const active = listing.status === 'ACTIVE';
    let acceptedOffer: {
      id: string;
      conversationId: string;
      proposerId: string;
      recipientId: string;
    } | null = null;
    let canceledOfferId: string | null = null;

    switch (action) {
      case 'RESERVE': {
        if (listing.status === 'RESERVED') return readDetail(tx, actor, listingId);
        assert(active, 'INVALID_LISTING_STATE', 'Bu ilan rezerve edilemez.', 409);
        const agreement = listing.acceptedOfferId
          ? await tx.offer.findFirst({
              where: { id: listing.acceptedOfferId, listingId, status: 'ACCEPTED' },
              select: { id: true, conversationId: true, proposerId: true, recipientId: true },
            })
          : null;
        assert(agreement, 'AGREEMENT_REQUIRED', 'Materyali ayırmak için önce bir talebi kabul et.', 409);
        acceptedOffer = agreement;
        data.status = 'RESERVED';
        break;
      }
      case 'SOLD':
        // ADR-013: a book counts as handed over only after both sides confirm (confirmListingDelivery).
        if (listing.status === 'SOLD') return readDetail(tx, actor, listingId);
        throw new AppError(
          'DELIVERY_CONFIRMATION_REQUIRED',
          'Teslim, veren "Teslim ettim" ve alan "Teslim aldım" dediğinde tamamlanır.',
          409,
        );
      case 'REOPEN':
        assert(active || listing.status === 'RESERVED', 'INVALID_LISTING_STATE', 'Bu ilan yeniden açılamaz.', 409);
        if (active && !listing.acceptedOfferId) return readDetail(tx, actor, listingId);
        if (listing.acceptedOfferId) {
          const canceled = await tx.offer.updateMany({
            where: { id: listing.acceptedOfferId, listingId, status: 'ACCEPTED' },
            data: { status: 'CANCELED' },
          });
          assert(canceled.count === 1, 'INVALID_AGREEMENT', 'İlanın anlaşma durumu değişti.', 409);
          canceledOfferId = listing.acceptedOfferId;
          data.acceptedOfferId = null;
        }
        data.status = 'ACTIVE';
        break;
      case 'ARCHIVE':
        if (listing.status === 'ARCHIVED') return readDetail(tx, actor, listingId);
        assert(active, 'INVALID_LISTING_STATE', 'Bu ilan arşivlenemez.', 409);
        assert(!listing.acceptedOfferId, 'AGREEMENT_EXISTS', 'İlanı arşivlemeden önce anlaşmayı iptal et.', 409);
        data.status = 'ARCHIVED';
        break;
    }

    const updated = await tx.listing.update({
      where: { id: listingId },
      data,
      select: listingDetailSelect(actor),
    });

    const members = await tx.conversationMember.findMany({
      where: { conversation: { listingId } },
      select: { userId: true },
    });
    const recipientIds = [...new Set([listing.sellerId, ...members.map((member) => member.userId)])];
    const listingPayload = {
      listingId,
      status: updated.status,
      acceptedOfferId: updated.acceptedOfferId,
      ...(canceledOfferId ? { canceledOfferId } : {}),
    };

    const pendingEvents: PendingUserEvent[] = recipientIds.map((userId) => ({
      userId,
      type: 'listing.updated',
      payload: listingPayload,
    }));

    if (action === 'RESERVE' && acceptedOffer) {
      const buyerId =
        acceptedOffer.proposerId === listing.sellerId
          ? acceptedOffer.recipientId
          : acceptedOffer.proposerId;
      if (buyerId !== listing.sellerId) {
        const notification = await createNotificationRecord(tx, {
          userId: buyerId,
          type: 'SYSTEM',
          title: 'Kitap senin için ayrıldı',
          body: `${listing.title} ilanı senin için rezerve edildi. Teslim aldığında "Teslim aldım" de.`,
          href: `/mesajlar/${acceptedOffer.conversationId}`,
        });
        pendingEvents.push({
          userId: buyerId,
          type: 'notification.created',
          payload: { notification },
        });
      }
    }

    await appendUserEvents(tx, pendingEvents);

    return toListingDetail(updated, actor);
  });
}

/**
 * Two-sided handover (ADR-013). The giver (listing owner) confirms "Teslim ettim", the receiver (other party of the
 * accepted request) confirms "Teslim aldım". Each confirmation is idempotent; when both exist the listing becomes SOLD
 * ("Teslim edildi"). Works for APPROVED ACTIVE listings with an agreement and for APPROVED RESERVED listings.
 */
export async function confirmListingDelivery(actor: Actor, id: string, input: unknown): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  const { action } = listingDeliverySchema.parse(input);
  return db.$transaction(async (tx) => {
    assertListingFound(await tx.listing.findFirst({ where: { id: listingId, ...listingVisibleTo(actor) }, select: { id: true } }));
    assertListingFound(await lockListing(tx, listingId));
    const listing = await tx.listing.findFirst({
      where: { id: listingId, universityId: actor.universityId },
      select: {
        id: true,
        title: true,
        materialType: true,
        status: true,
        moderationStatus: true,
        sellerId: true,
        acceptedOfferId: true,
      },
    });
    assertListingFound(listing);
    const agreement = listing.acceptedOfferId
      ? await tx.offer.findFirst({
          where: { id: listing.acceptedOfferId, listingId, status: 'ACCEPTED' },
          select: { id: true, conversationId: true, proposerId: true, recipientId: true, deliveredAt: true, receivedAt: true },
        })
      : null;
    const receiverId = agreement
      ? agreement.proposerId === listing.sellerId ? agreement.recipientId : agreement.proposerId
      : null;
    const isGiver = actor.userId === listing.sellerId;
    const isReceiver = actor.userId === receiverId;
    // Non-parties learn nothing about the agreement.
    assert(isGiver || isReceiver, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
    assertListingApproved(listing.moderationStatus);
    assert(
      listing.materialType === 'PHYSICAL',
      'DIGITAL_LISTING_NO_HANDOVER',
      'Dijital kaynaklarda ayırma veya fiziksel teslim işlemi yapılmaz.',
      409,
    );
    if (listing.status === 'SOLD') return readDetail(tx, actor, listingId);
    assert(
      agreement && receiverId && (listing.status === 'ACTIVE' || listing.status === 'RESERVED'),
      'AGREEMENT_REQUIRED',
      'Teslim onayı için önce bir talebi kabul etmelisin.',
      409,
    );
    assert(
      action === 'DELIVERED' ? isGiver : isReceiver,
      'DELIVERY_FORBIDDEN',
      action === 'DELIVERED' ? '"Teslim ettim" yalnızca materyali veren kişi içindir.' : '"Teslim aldım" yalnızca materyali alan kişi içindir.',
      403,
    );

    const field = action === 'DELIVERED' ? 'deliveredAt' : 'receivedAt';
    if (agreement[field]) return readDetail(tx, actor, listingId);
    const now = new Date();
    const updatedOffer = await tx.offer.update({
      where: { id: agreement.id },
      data: { [field]: now },
      select: { deliveredAt: true, receivedAt: true },
    });
    const completed = Boolean(updatedOffer.deliveredAt && updatedOffer.receivedAt);
    if (completed) await tx.listing.update({ where: { id: listingId }, data: { status: 'SOLD' } });

    const otherId = isGiver ? receiverId : listing.sellerId;
    const notification = await createNotificationRecord(tx, {
      userId: otherId,
      type: 'SYSTEM',
      title: completed
        ? 'Teslim tamamlandı'
        : isGiver ? 'Materyali teslim ettiğini bildirdi' : 'Materyali teslim aldığını bildirdi',
      body: completed
        ? `${listing.title} için iki taraf da teslimi onayladı.`
        : isGiver
          ? `${listing.title} materyalini aldıysan ilan sayfasından "Teslim aldım" de.`
          : `${listing.title} materyalini teslim ettiysen ilan sayfasından "Teslim ettim" de.`,
      href: `/ilan/${listingId}`,
    });
    const payload = {
      listingId,
      status: completed ? ('SOLD' as const) : listing.status,
      acceptedOfferId: agreement.id,
      deliveredAt: updatedOffer.deliveredAt?.toISOString() ?? null,
      receivedAt: updatedOffer.receivedAt?.toISOString() ?? null,
    };
    await appendUserEvents(tx, [
      { userId: listing.sellerId, type: 'listing.updated', payload },
      { userId: receiverId, type: 'listing.updated', payload },
      { userId: otherId, type: 'notification.created', payload: { notification } },
    ]);
    return readDetail(tx, actor, listingId);
  });
}

export async function listOwnListings(actor: Actor, input: OwnListingsInput = {}): Promise<OwnListingPageDTO> {
  const { limit, status, tab, cursor } = ownListingsSchema.parse(input);
  const boundary = decodeListingCursor(cursor, 'own');

  const andClauses: Prisma.ListingWhereInput[] = [];
  if (tab) andClauses.push(ownListingTabWhere(tab));
  if (status) andClauses.push({ status });
  if (boundary) {
    andClauses.push({
      OR: [
        { createdAt: { lt: boundary.createdAt } },
        { createdAt: boundary.createdAt, id: { lt: boundary.id } },
      ],
    });
  }

  // Owner-deleted listings (ADR-019) are gone for their owner: not listed and not counted.
  const baseWhere: Prisma.ListingWhereInput = {
    universityId: actor.universityId,
    sellerId: actor.userId,
    status: { not: 'DELETED' },
  };

  const [rows, grouped] = await Promise.all([
    db.listing.findMany({
      where: {
        ...baseWhere,
        ...(andClauses.length > 0 ? { AND: andClauses } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: ownListingCardSelect(actor),
    }),
    db.listing.groupBy({
      by: ['moderationStatus', 'status'],
      where: baseWhere,
      _count: { _all: true },
    }),
  ]);

  const counts: OwnListingCountsDTO = {
    drafts: 0,
    pending: 0,
    rejected: 0,
    live: 0,
    in_delivery: 0,
    done: 0,
    removed: 0,
  };
  for (const group of grouped) {
    const n = group._count._all;
    if (group.moderationStatus === 'REMOVED' || group.status === 'HIDDEN') {
      counts.removed += n;
    } else if (group.moderationStatus === 'DRAFT') {
      counts.drafts += n;
    } else if (group.moderationStatus === 'PENDING') {
      counts.pending += n;
    } else if (group.moderationStatus === 'REJECTED') {
      counts.rejected += n;
    } else if (group.moderationStatus === 'APPROVED') {
      if (group.status === 'ACTIVE') counts.live += n;
      else if (group.status === 'RESERVED') counts.in_delivery += n;
      else if (group.status === 'SOLD' || group.status === 'ARCHIVED') counts.done += n;
    }
  }

  const page = rows.slice(0, limit);
  return {
    items: page.map(toOwnListingCard),
    nextCursor: rows.length > limit ? encodeListingCursor('own', page[page.length - 1]) : null,
    counts,
  };
}

export async function getListingMetadata(actor: Viewer): Promise<ListingMetadataDTO> {
  const where = { universityId: actor.universityId };
  const [departments, courses] = await Promise.all([
    db.department.findMany({
      where,
      select: { id: true, code: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    db.course.findMany({
      where,
      select: { id: true, code: true, name: true, departmentId: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return { departments, courses };
}
