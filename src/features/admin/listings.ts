import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db, lockListing } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertAdmin, assertModerator, type Actor } from '@/lib/permissions';
import { discardStoredListingFile, discardStoredListingImage } from '@/lib/storage';
import { createNotification } from '@/features/notifications/service';
import { ACTIVE_REPORT_STATUSES } from '@/features/moderation/contracts';
import { buildListingSnapshot } from '@/features/moderation/snapshots';
import {
  listAdminListingsQuerySchema,
  moderateListingSchema,
  type AdminListingPageDTO,
  type ListAdminListingsQueryInput,
  type ModerateListingInput,
} from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';

/** Listing states a restored listing may return to (read back from the hide audit entry). */
const RESTORABLE = ['ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED'] as const;
type Restorable = (typeof RESTORABLE)[number];

export async function listAdminListings(actor: Actor, input: ListAdminListingsQueryInput): Promise<AdminListingPageDTO> {
  assertModerator(actor);
  const { q, status, cursor, limit } = listAdminListingsQuerySchema.parse(input);
  const where: Prisma.ListingWhereInput = {
    universityId: actor.universityId,
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { seller: { email: { contains: q, mode: 'insensitive' } } },
            { seller: { profile: { displayName: { contains: q, mode: 'insensitive' } } } },
          ],
        }
      : {}),
    ...keysetWhere(decodeCursor(cursor), 'desc'),
  };
  const rows = await db.listing.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      id: true,
      title: true,
      status: true,
      moderationStatus: true,
      createdAt: true,
      seller: { select: { id: true, name: true, profile: { select: { displayName: true } } } },
      _count: { select: { reports: { where: { status: { in: [...ACTIVE_REPORT_STATUSES] } } } } },
    },
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return {
    items: page.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      moderationStatus: row.moderationStatus,
      seller: { id: row.seller.id, displayName: row.seller.profile?.displayName ?? row.seller.name },
      createdAt: row.createdAt.toISOString(),
      activeReportCount: row._count.reports,
    })),
    nextCursor,
  };
}

type ListingModerationOptions = {
  reportId?: string;
  /** Hiding an already hidden listing is a no-op instead of a 409 (used when a report closes it). */
  allowNoop?: boolean;
  /** Optional sink collecting storage keys of deleted PROPOSED images to discard after commit. */
  deletedStorageKeys?: string[];
  /** Optional sink collecting storage keys of deleted PROPOSED files to discard after commit. */
  deletedFileStorageKeys?: string[];
};

/**
 * Hides or restores a listing inside the caller's transaction: status change, ModerationAction,
 * AuditLog and a SYSTEM notification to the seller. Shared by `/api/admin/listings` and report review.
 */
export async function applyListingModeration(
  tx: Prisma.TransactionClient,
  actor: Actor,
  listingId: string,
  action: 'HIDE' | 'RESTORE',
  reason: string,
  options: ListingModerationOptions = {},
): Promise<{ id: string; status: string }> {
  if (action === 'RESTORE') assertAdmin(actor);
  if (!(await lockListing(tx, listingId))) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
  const listing = await tx.listing.findFirst({
    where: { id: listingId, universityId: actor.universityId },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      materialType: true,
      condition: true,
      courseId: true,
      priceMode: true,
      status: true,
      moderationStatus: true,
      sellerId: true,
    },
  });
  if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
  if (listing.status === 'DELETED') {
    // Owner-deleted listings stay read-only history for staff (ADR-019).
    if (action === 'HIDE' && options.allowNoop) return { id: listing.id, status: 'DELETED' };
    throw new AppError('LISTING_DELETED', 'İlan sahibi tarafından silindi; üzerinde işlem yapılamaz.', 409);
  }

  const now = new Date();
  let nextStatus: Restorable | 'HIDDEN';
  let submissionId: string | null = null;

  if (action === 'HIDE') {
    if (listing.status === 'HIDDEN') {
      if (options.allowNoop) return { id: listing.id, status: 'HIDDEN' };
      throw new AppError('ALREADY_HIDDEN', 'İlan zaten gizli.', 409);
    }
    if (listing.status === 'DRAFT' || listing.moderationStatus === 'DRAFT') {
      throw new AppError('INVALID_STATE', 'Taslak ilanlar gizlenemez.', 409);
    }
    nextStatus = 'HIDDEN';

    await tx.listing.update({
      where: { id: listing.id },
      data: {
        status: nextStatus,
        moderationStatus: 'REMOVED',
        removalReason: reason,
        moderatedAt: now,
        moderatedById: actor.userId,
      },
    });

    await tx.moderationSubmission.updateMany({
      where: { listingId: listing.id, decision: 'PENDING' },
      data: { decision: 'WITHDRAWN', decidedAt: now, decidedById: actor.userId },
    });

    const proposedImages = await tx.listingImage.findMany({
      where: { listingId: listing.id, revisionState: 'PROPOSED' },
      select: { id: true, storageKey: true },
    });
    if (proposedImages.length > 0) {
      await tx.listingImage.deleteMany({
        where: { id: { in: proposedImages.map((img) => img.id) } },
      });
      if (options.deletedStorageKeys) {
        for (const img of proposedImages) options.deletedStorageKeys.push(img.storageKey);
      }
    }
    await tx.listingImage.updateMany({
      where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
      data: { revisionState: 'LIVE', pendingSubmissionId: null },
    });

    const proposedFiles = await tx.listingFile.findMany({
      where: { listingId: listing.id, revisionState: 'PROPOSED' },
      select: { id: true, storageKey: true },
    });
    if (proposedFiles.length > 0) {
      await tx.listingFile.deleteMany({
        where: { id: { in: proposedFiles.map((file) => file.id) } },
      });
      if (options.deletedFileStorageKeys) {
        for (const file of proposedFiles) options.deletedFileStorageKeys.push(file.storageKey);
      }
    }
    await tx.listingFile.updateMany({
      where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
      data: { revisionState: 'LIVE', pendingSubmissionId: null },
    });
  } else {
    if (listing.status !== 'HIDDEN') throw new AppError('NOT_HIDDEN', 'İlan gizli değil.', 409);
    const lastHide = await tx.auditLog.findFirst({
      where: {
        universityId: actor.universityId,
        targetType: 'LISTING',
        targetId: listing.id,
        action: { in: ['HIDE_LISTING', 'REMOVE_LISTING'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { meta: true },
    });
    const previous = (lastHide?.meta as { previousStatus?: string } | null)?.previousStatus;
    nextStatus = RESTORABLE.find((value) => value === previous) ?? 'ACTIVE';

    await tx.listing.update({
      where: { id: listing.id },
      data: {
        status: nextStatus,
        moderationStatus: 'PENDING',
        removalReason: null,
        submittedAt: now,
        moderatedAt: now,
        moderatedById: actor.userId,
      },
    });

    await tx.moderationSubmission.updateMany({
      where: { listingId: listing.id, decision: 'PENDING' },
      data: { decision: 'SUPERSEDED', decidedAt: now, decidedById: actor.userId },
    });

    const revAgg = await tx.moderationSubmission.aggregate({
      where: { listingId: listing.id },
      _max: { revision: true },
    });
    const nextRevision = (revAgg._max.revision ?? 0) + 1;

    const liveImages = await tx.listingImage.findMany({
      where: { listingId: listing.id, revisionState: 'LIVE' },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const liveFiles = await tx.listingFile.findMany({
      where: { listingId: listing.id, revisionState: 'LIVE' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const snapshot = buildListingSnapshot(
      {
        title: listing.title,
        description: listing.description,
        category: listing.category,
        materialType: listing.materialType,
        condition: listing.condition,
        courseId: listing.courseId,
        priceMode: listing.priceMode,
      },
      {
        imageIds: liveImages.map((img) => img.id),
        fileIds: liveFiles.map((file) => file.id),
      },
    );

    const created = await tx.moderationSubmission.create({
      data: {
        universityId: actor.universityId,
        target: 'LISTING',
        kind: 'INITIAL',
        listingId: listing.id,
        authorId: listing.sellerId,
        revision: nextRevision,
        snapshot,
        decision: 'PENDING',
        submittedAt: now,
      },
      select: { id: true },
    });
    submissionId = created.id;
  }

  await tx.moderationAction.create({
    data: {
      moderatorId: actor.userId,
      reportId: options.reportId ?? null,
      submissionId,
      action: action === 'HIDE' ? 'HIDE_LISTING' : 'RESTORE_LISTING',
      reason,
    },
  });
  await writeAudit(tx, {
    universityId: actor.universityId,
    actorId: actor.userId,
    action: action === 'HIDE' ? 'HIDE_LISTING' : 'RESTORE_LISTING',
    targetType: 'LISTING',
    targetId: listing.id,
    reason,
    meta: {
      previousStatus: listing.status,
      previousModerationStatus: listing.moderationStatus,
      status: nextStatus,
      moderationStatus: action === 'HIDE' ? 'REMOVED' : 'PENDING',
      submissionId,
      reportId: options.reportId ?? null,
    },
  });
  await createNotification(tx, {
    userId: listing.sellerId,
    type: 'SYSTEM',
    title: action === 'HIDE' ? 'İlanın yayından kaldırıldı' : 'İlanın yeniden incelemeye alındı',
    body:
      action === 'HIDE'
        ? `“${listing.title}” ilanı moderasyon incelemesi nedeniyle gizlendi. Sorun olduğunu düşünüyorsan destek ekibine yaz.`
        : `“${listing.title}” ilanı geri alındı ve yönetici onayı için incelemeye alındı.`,
    href: '/ilanlarim',
  });
  return { id: listing.id, status: nextStatus };
}

export async function moderateAdminListing(actor: Actor, listingId: string, input: ModerateListingInput) {
  assertModerator(actor);
  const { action, reason } = moderateListingSchema.parse(input);
  if (action === 'RESTORE') assertAdmin(actor);
  const deletedStorageKeys: string[] = [];
  const deletedFileStorageKeys: string[] = [];
  const result = await db.$transaction((tx) =>
    applyListingModeration(tx, actor, listingId, action, reason, {
      deletedStorageKeys,
      deletedFileStorageKeys,
    }),
  );
  if (deletedStorageKeys.length > 0) {
    await Promise.all(deletedStorageKeys.map((key) => discardStoredListingImage(key)));
  }
  if (deletedFileStorageKeys.length > 0) {
    await Promise.all(deletedFileStorageKeys.map((key) => discardStoredListingFile(key)));
  }
  return result;
}
