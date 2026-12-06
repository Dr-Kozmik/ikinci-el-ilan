import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db, lockListing } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import { createNotification } from '@/features/notifications/service';
import { ACTIVE_REPORT_STATUSES } from '@/features/moderation/contracts';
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
  if (!(await lockListing(tx, listingId))) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
  const listing = await tx.listing.findFirst({
    where: { id: listingId, universityId: actor.universityId },
    select: { id: true, title: true, status: true, sellerId: true },
  });
  if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);

  let nextStatus: Restorable | 'HIDDEN';
  if (action === 'HIDE') {
    if (listing.status === 'HIDDEN') {
      if (options.allowNoop) return { id: listing.id, status: 'HIDDEN' };
      throw new AppError('ALREADY_HIDDEN', 'İlan zaten gizli.', 409);
    }
    if (listing.status === 'DRAFT') throw new AppError('INVALID_STATE', 'Taslak ilanlar gizlenemez.', 409);
    nextStatus = 'HIDDEN';
  } else {
    if (listing.status !== 'HIDDEN') throw new AppError('NOT_HIDDEN', 'İlan gizli değil.', 409);
    const lastHide = await tx.auditLog.findFirst({
      where: { universityId: actor.universityId, targetType: 'LISTING', targetId: listing.id, action: 'HIDE_LISTING' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { meta: true },
    });
    const previous = (lastHide?.meta as { previousStatus?: string } | null)?.previousStatus;
    nextStatus = RESTORABLE.find((value) => value === previous) ?? 'ACTIVE';
  }

  await tx.listing.update({ where: { id: listing.id }, data: { status: nextStatus } });
  await tx.moderationAction.create({
    data: {
      moderatorId: actor.userId,
      reportId: options.reportId ?? null,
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
      status: nextStatus,
      reportId: options.reportId ?? null,
    },
  });
  await createNotification(tx, {
    userId: listing.sellerId,
    type: 'SYSTEM',
    title: action === 'HIDE' ? 'İlanın yayından kaldırıldı' : 'İlanın yeniden yayında',
    body:
      action === 'HIDE'
        ? `“${listing.title}” ilanı moderasyon incelemesi nedeniyle gizlendi. Sorun olduğunu düşünüyorsan destek ekibine yaz.`
        : `“${listing.title}” ilanı incelendi ve yeniden görünür hale getirildi.`,
    href: '/ilanlarim',
  });
  return { id: listing.id, status: nextStatus };
}

export async function moderateAdminListing(actor: Actor, listingId: string, input: ModerateListingInput) {
  assertModerator(actor);
  const { action, reason } = moderateListingSchema.parse(input);
  return db.$transaction((tx) => applyListingModeration(tx, actor, listingId, action, reason));
}
