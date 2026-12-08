import 'server-only';
import { z } from 'zod';
import type { Listing, Prisma } from '@/generated/prisma/client';
import { appendUserEvents, type PendingUserEvent } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { isGuest, type Viewer } from '@/lib/viewer';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingImage } from '@/lib/storage';
import {
  assertListingEditable,
  assertListingFound,
  assertNoOpenOffers,
  listingVisibleTo,
  lockOwnedListing,
} from './access';
import {
  createListingSchema,
  listingStateSchema,
  marketplaceIdSchema,
  ownListingsSchema,
  updateListingSchema,
  type GuestListingDetailDTO,
  type ListingDetailDTO,
  type ListingMetadataDTO,
  type ListingPageDTO,
  type OwnListingsInput,
  type UpdateListingInput,
} from './contracts';
import {
  guestListingDetailSelect,
  listingCardSelect,
  listingDetailSelect,
  toGuestListingDetail,
  toListingCard,
  toListingDetail,
} from './dto';
import { decodeListingCursor, encodeListingCursor } from './pagination';

const publishContentSchema = z.object({
  title: z.string().min(3, 'Başlık en az 3 karakter olmalı.'),
  description: z.string().min(10, 'Açıklama en az 10 karakter olmalı.'),
});

function listingChanges(input: UpdateListingInput, current?: Listing) {
  const priceMode = input.priceMode ?? current?.priceMode ?? 'FREE';
  const priceKurus = input.priceKurus ?? (priceMode === 'FREE' ? 0 : current?.priceKurus ?? 0);
  assert(
    priceMode === 'FREE' ? priceKurus === 0 : priceKurus > 0,
    'INVALID_PRICE',
    'Ücretsiz ilanların fiyatı sıfır, ücretli ilanların fiyatı pozitif olmalı.',
  );

  return {
    title: input.title ?? current?.title ?? '',
    description: input.description ?? current?.description ?? '',
    category: input.category ?? current?.category ?? 'BOOK',
    condition: input.condition ?? current?.condition ?? 'GOOD',
    courseId: input.courseId === undefined ? current?.courseId ?? null : input.courseId,
    priceMode,
    priceKurus,
  };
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

export async function createListing(actor: Actor, input: unknown): Promise<ListingDetailDTO> {
  const data = listingChanges(createListingSchema.parse(input));
  await enforceRateLimit(RATE_LIMITS.listingCreate, actor.userId);
  return db.$transaction(async (tx) => {
    await assertCampusCourse(tx, actor, data.courseId);
    const listing = await tx.listing.create({
      data: { ...data, universityId: actor.universityId, sellerId: actor.userId, status: 'DRAFT' },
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
    assertListingEditable(current.status);
    const data = listingChanges(update, current);
    const hasChanges = Object.entries(data).some(([key, value]) => current[key as keyof typeof data] !== value);
    if (!hasChanges) return readDetail(tx, actor, listingId);

    if (current.status === 'ACTIVE') {
      await assertNoOpenOffers(tx, listingId);
      publishContentSchema.parse(data);
    }
    if (data.courseId !== current.courseId) await assertCampusCourse(tx, actor, data.courseId);
    const listing = await tx.listing.update({
      where: { id: listingId },
      data,
      select: listingDetailSelect(actor),
    });
    return toListingDetail(listing, actor);
  });
}

export async function deleteListing(actor: Actor, id: string): Promise<void> {
  const listingId = marketplaceIdSchema.parse(id);
  const images = await db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);
    assert(listing.status === 'DRAFT', 'LISTING_NOT_DRAFT', 'Yalnızca taslak ilanlar silinebilir.', 409);
    const { images } = await tx.listing.delete({
      where: { id: listingId },
      select: { images: { select: { storageKey: true } } },
    });
    return images;
  });
  await Promise.all(images.map(({ storageKey }) => discardStoredListingImage(storageKey)));
}

export async function publishListing(actor: Actor, id: string): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  return db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);
    if (listing.status === 'ACTIVE') return readDetail(tx, actor, listingId);
    assert(listing.status === 'DRAFT', 'LISTING_NOT_DRAFT', 'Yalnızca taslak ilanlar yayınlanabilir.', 409);
    publishContentSchema.parse(listing);
    const updated = await tx.listing.update({
      where: { id: listingId },
      data: { status: 'ACTIVE' },
      select: listingDetailSelect(actor),
    });
    return toListingDetail(updated, actor);
  });
}

export async function changeListingState(actor: Actor, id: string, input: unknown): Promise<ListingDetailDTO> {
  const listingId = marketplaceIdSchema.parse(id);
  const { action } = listingStateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, listingId);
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
        assert(agreement, 'AGREEMENT_REQUIRED', 'Rezervasyon için kabul edilmiş teklif gerekli.', 409);
        acceptedOffer = agreement;
        data.status = 'RESERVED';
        break;
      }
      case 'SOLD':
        if (listing.status === 'SOLD') return readDetail(tx, actor, listingId);
        assert(active || listing.status === 'RESERVED', 'INVALID_LISTING_STATE', 'Bu ilan satıldı olarak işaretlenemez.', 409);
        if (listing.acceptedOfferId) {
          acceptedOffer = await tx.offer.findFirst({
            where: { id: listing.acceptedOfferId, listingId, status: 'ACCEPTED' },
            select: { id: true, conversationId: true, proposerId: true, recipientId: true },
          });
        }
        data.status = 'SOLD';
        break;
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

    if ((action === 'RESERVE' || action === 'SOLD') && acceptedOffer) {
      const buyerId =
        acceptedOffer.proposerId === listing.sellerId
          ? acceptedOffer.recipientId
          : acceptedOffer.proposerId;
      if (buyerId !== listing.sellerId) {
        const notification = await createNotificationRecord(tx, {
          userId: buyerId,
          type: 'SYSTEM',
          title:
            action === 'RESERVE'
              ? 'İlan senin için rezerve edildi'
              : 'İlan satıldı olarak işaretlendi',
          body:
            action === 'RESERVE'
              ? `${listing.title} ilanı satıcı tarafından senin için rezerve edildi.`
              : `${listing.title} ilanı satıcı tarafından satıldı olarak işaretlendi.`,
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

export async function listOwnListings(actor: Actor, input: OwnListingsInput = {}): Promise<ListingPageDTO> {
  const { limit, status, cursor } = ownListingsSchema.parse(input);
  const boundary = decodeListingCursor(cursor, 'own');
  const rows = await db.listing.findMany({
    where: {
      universityId: actor.universityId,
      sellerId: actor.userId,
      status,
      OR: boundary ? [
        { createdAt: { lt: boundary.createdAt } },
        { createdAt: boundary.createdAt, id: { lt: boundary.id } },
      ] : undefined,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: listingCardSelect(actor),
  });
  const page = rows.slice(0, limit);
  return {
    items: page.map(toListingCard),
    nextCursor: rows.length > limit ? encodeListingCursor('own', page[page.length - 1]) : null,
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
