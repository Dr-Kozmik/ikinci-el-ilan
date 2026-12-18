import 'server-only';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { db, lockListing } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import {
  assertNotBlocked,
  isPrismaUniqueViolation,
  requireMemberConversation,
  resolveCampusDisplayName,
  unhideConversation,
} from '@/features/conversations/access';
import { realtimeIdSchema } from '@/features/conversations/contracts';
import { appendUserEvents, type PendingUserEvent } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';
import {
  counterOfferSchema,
  createOfferSchema,
  listOwnOffersSchema,
  offerIdSchema,
  type CounterOfferInput,
  type CreateOfferInput,
  type ListOwnOffersInput,
  type OfferDTO,
  type OwnOfferItemDTO,
  type OwnOffersPageDTO,
} from './contracts';

const offerSelect = {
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
} satisfies Prisma.OfferSelect;

type OfferRow = Prisma.OfferGetPayload<{ select: typeof offerSelect }>;

export function toOfferDTO(row: OfferRow): OfferDTO {
  return {
    id: row.id,
    listingId: row.listingId,
    conversationId: row.conversationId,
    proposerId: row.proposerId,
    recipientId: row.recipientId,
    amountKurus: row.amountKurus,
    clientOfferId: row.clientOfferId,
    previousOfferId: row.previousOfferId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Loads an offer ONLY if its conversation belongs to the actor's campus and actor is a member.
 * Always throws 404 (never 403) to avoid disclosing offer existence to non-members.
 */
async function requireMemberOffer(
  tx: Prisma.TransactionClient,
  actor: Actor,
  offerId: string,
) {
  const offer = await tx.offer.findFirst({
    where: {
      id: offerId,
      conversation: {
        listing: { universityId: actor.universityId },
        members: { some: { userId: actor.userId } },
      },
    },
    select: {
      ...offerSelect,
      listing: {
        select: {
          id: true,
          universityId: true,
          title: true,
          status: true,
          acceptedOfferId: true,
          sellerId: true,
        },
      },
    },
  });

  assert(offer, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
  return offer;
}

export async function createOffer(
  actor: Actor,
  conversationIdInput: string,
  input: CreateOfferInput,
): Promise<OfferDTO> {
  const conversationId = realtimeIdSchema.parse(conversationIdInput);
  const parsed = createOfferSchema.parse(input);
  await enforceRateLimit(RATE_LIMITS.offer, actor.userId);

  if (parsed.previousOfferId) throw counterDisabled();

  const { clientOfferId } = parsed;
  // ADR-013: an interest request ("talip ol") has no amount.
  const amountKurus = 0;

  try {
    return await db.$transaction(async (tx) => {
      const { conversation, otherUserId } = await requireMemberConversation(
        tx,
        actor,
        conversationId,
      );

      const existing = await tx.offer.findUnique({
        where: {
          conversationId_proposerId_clientOfferId: {
            conversationId,
            proposerId: actor.userId,
            clientOfferId,
          },
        },
        select: offerSelect,
      });
      if (existing) {
        return toOfferDTO(existing);
      }

      const locked = await lockListing(tx, conversation.listingId);
      assert(locked, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);

      const listing = await tx.listing.findFirst({
        where: { id: conversation.listingId, universityId: actor.universityId },
        select: {
          id: true,
          title: true,
          materialType: true,
          status: true,
          moderationStatus: true,
          acceptedOfferId: true,
        },
      });
      assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
      assert(
        listing.moderationStatus === 'APPROVED',
        'LISTING_NOT_APPROVED',
        'Bu ilan henüz onaylanmadığı veya kaldırıldığı için teklif verilemez.',
        409,
      );
      assert(
        listing.materialType === 'PHYSICAL',
        'DIGITAL_LISTING_NO_OFFER',
        'Dijital kaynaklara talep gönderilemez; dosyaları doğrudan indirebilirsin.',
        409,
      );
      assert(
        listing.status === 'ACTIVE',
        'LISTING_NOT_ACTIVE',
        'Bu ilan için şu anda teklif verilemez.',
        409,
      );
      assert(
        listing.acceptedOfferId === null,
        'OFFER_ALREADY_ACCEPTED',
        'Bu ilan için zaten kabul edilmiş bir teklif var.',
        409,
      );

      await assertNotBlocked(tx, actor.userId, otherUserId);
      assert(
        conversation.buyerId === actor.userId,
        'FORBIDDEN_OFFER_ACTION',
        'Kendi ilanına talip olamazsın.',
        403,
      );

      // One open request per member and listing: asking twice returns the existing one.
      const open = await tx.offer.findFirst({
        where: { conversationId, proposerId: actor.userId, status: { in: ['PENDING', 'ACCEPTED'] } },
        select: offerSelect,
      });
      if (open) return toOfferDTO(open);

      const created = await tx.offer.create({
        data: {
          listingId: listing.id,
          conversationId,
          proposerId: actor.userId,
          recipientId: otherUserId,
          amountKurus,
          clientOfferId,
          status: 'PENDING',
        },
        select: offerSelect,
      });

      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: created.createdAt },
      });
      await unhideConversation(tx, conversationId);

      const dto = toOfferDTO(created);
      const notification = await createNotificationRecord(tx, {
        userId: otherUserId,
        type: 'OFFER',
        title: `${actor.displayName} ilanına talip oldu`,
        body: `${listing.title} ilanına yeni bir talep geldi. Kabul edersen materyal bu kişiye ayrılır.`,
        href: `/mesajlar/${conversationId}`,
      });

      await appendUserEvents(tx, [
        {
          userId: actor.userId,
          type: 'offer.created',
          payload: { conversationId, listingId: listing.id, offer: dto },
        },
        {
          userId: otherUserId,
          type: 'offer.created',
          payload: { conversationId, listingId: listing.id, offer: dto },
        },
        {
          userId: otherUserId,
          type: 'notification.created',
          payload: { notification },
        },
      ]);

      return dto;
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      const existing = await db.offer.findUnique({
        where: {
          conversationId_proposerId_clientOfferId: {
            conversationId,
            proposerId: actor.userId,
            clientOfferId,
          },
        },
        select: offerSelect,
      });
      if (existing) return toOfferDTO(existing);
    }
    throw error;
  }
}

/**
 * Counteroffers do not exist since ADR-013: interest requests carry no amount, so there is nothing to negotiate.
 * The route stays so older clients get a clear 409 instead of a 404.
 */
export async function counterOffer(
  _actor: Actor,
  offerIdInput: string,
  input: CounterOfferInput,
): Promise<OfferDTO> {
  offerIdSchema.parse(offerIdInput);
  counterOfferSchema.parse(input);
  throw counterDisabled();
}

function counterDisabled() {
  return new AppError('COUNTER_DISABLED', 'Kampüs360’ta karşı teklif yok; talebi kabul edebilir ya da reddedebilirsin.', 409);
}

export async function acceptOffer(actor: Actor, offerIdInput: string): Promise<OfferDTO> {
  const offerId = offerIdSchema.parse(offerIdInput);

  try {
    return await db.$transaction(async (tx) => {
      const initial = await requireMemberOffer(tx, actor, offerId);

      assert(
        initial.recipientId === actor.userId,
        'FORBIDDEN_OFFER_ACTION',
        'Yalnızca teklifi alan kişi teklifi kabul edebilir.',
        403,
      );

      const locked = await lockListing(tx, initial.listingId);
      assert(locked, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);

      const [listing, current] = await Promise.all([
        tx.listing.findFirst({
          where: { id: initial.listingId, universityId: actor.universityId },
          select: { id: true, title: true, status: true, moderationStatus: true, acceptedOfferId: true },
        }),
        tx.offer.findUnique({
          where: { id: initial.id },
          select: offerSelect,
        }),
      ]);

      assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
      assert(current, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
      assert(
        listing.moderationStatus === 'APPROVED',
        'LISTING_NOT_APPROVED',
        'Bu ilan onaylı olmadığı için teklif kabul edilemez.',
        409,
      );
      assert(
        listing.status === 'ACTIVE',
        'LISTING_NOT_ACTIVE',
        'Bu ilan artık aktif olmadığı için teklif kabul edilemez.',
        409,
      );
      assert(
        listing.acceptedOfferId === null,
        'OFFER_ALREADY_ACCEPTED',
        'Bu ilan için zaten kabul edilmiş bir teklif var.',
        409,
      );
      assert(
        current.status === 'PENDING',
        current.status === 'ACCEPTED' ? 'OFFER_ALREADY_ACCEPTED' : 'OFFER_NOT_PENDING',
        current.status === 'ACCEPTED'
          ? 'Bu teklif zaten kabul edildi.'
          : 'Bu teklif artık kabul edilemez.',
        409,
      );

      await assertNotBlocked(tx, current.proposerId, current.recipientId);

      const accepted = await tx.offer.update({
        where: { id: current.id },
        data: { status: 'ACCEPTED' },
        select: offerSelect,
      });

      await tx.listing.update({
        where: { id: listing.id },
        data: { acceptedOfferId: accepted.id },
      });

      const competing = await tx.offer.findMany({
        where: {
          listingId: listing.id,
          id: { not: accepted.id },
          status: 'PENDING',
        },
        select: offerSelect,
      });

      const now = new Date();
      if (competing.length > 0) {
        await tx.offer.updateMany({
          where: {
            id: { in: competing.map((o) => o.id) },
            status: 'PENDING',
          },
          data: { status: 'REJECTED' },
        });
      }

      await tx.conversation.update({
        where: { id: accepted.conversationId },
        data: { updatedAt: accepted.updatedAt },
      });

      const acceptedDto = toOfferDTO(accepted);
      const pendingEvents: PendingUserEvent[] = [];

      const winnerNotification = await createNotificationRecord(tx, {
        userId: accepted.proposerId,
        type: 'OFFER',
        title: `${actor.displayName} talebini kabul etti`,
        body: `${listing.title} materyali sana verilecek. Buluşup teslim aldığında ilan sayfasından "Teslim aldım" de.`,
        href: `/mesajlar/${accepted.conversationId}`,
      });

      pendingEvents.push(
        {
          userId: accepted.proposerId,
          type: 'offer.updated',
          payload: {
            conversationId: accepted.conversationId,
            listingId: listing.id,
            offer: acceptedDto,
            listingStatus: listing.status,
            acceptedOfferId: accepted.id,
          },
        },
        {
          userId: accepted.recipientId,
          type: 'offer.updated',
          payload: {
            conversationId: accepted.conversationId,
            listingId: listing.id,
            offer: acceptedDto,
            listingStatus: listing.status,
            acceptedOfferId: accepted.id,
          },
        },
        {
          userId: accepted.proposerId,
          type: 'notification.created',
          payload: { notification: winnerNotification },
        },
      );

      for (const otherOffer of competing) {
        const rejectedDto: OfferDTO = {
          ...toOfferDTO(otherOffer),
          status: 'REJECTED',
          updatedAt: now.toISOString(),
        };

        pendingEvents.push(
          {
            userId: otherOffer.proposerId,
            type: 'offer.updated',
            payload: {
              conversationId: otherOffer.conversationId,
              listingId: listing.id,
              offer: rejectedDto,
              listingStatus: listing.status,
              acceptedOfferId: accepted.id,
            },
          },
          {
            userId: otherOffer.recipientId,
            type: 'offer.updated',
            payload: {
              conversationId: otherOffer.conversationId,
              listingId: listing.id,
              offer: rejectedDto,
              listingStatus: listing.status,
              acceptedOfferId: accepted.id,
            },
          },
        );

        const notifyTargets = [otherOffer.proposerId, otherOffer.recipientId].filter(
          (uid) =>
            uid !== actor.userId &&
            uid !== accepted.proposerId &&
            uid !== accepted.recipientId,
        );

        for (const notifyUserId of notifyTargets) {
          const rejectedNotification = await createNotificationRecord(tx, {
            userId: notifyUserId,
            type: 'OFFER',
            title: 'Kitap başka birine verildi',
            body: `${listing.title} ilanındaki talebin kapatıldı.`,
            href: `/mesajlar/${otherOffer.conversationId}`,
          });
          pendingEvents.push({
            userId: notifyUserId,
            type: 'notification.created',
            payload: { notification: rejectedNotification },
          });
        }
      }

      await appendUserEvents(tx, pendingEvents);

      return acceptedDto;
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new AppError(
        'OFFER_ALREADY_ACCEPTED',
        'Bu ilan için zaten kabul edilmiş bir teklif var.',
        409,
      );
    }
    throw error;
  }
}

export async function rejectOffer(actor: Actor, offerIdInput: string): Promise<OfferDTO> {
  const offerId = offerIdSchema.parse(offerIdInput);

  return db.$transaction(async (tx) => {
    const initial = await requireMemberOffer(tx, actor, offerId);

    assert(
      initial.recipientId === actor.userId,
      'FORBIDDEN_OFFER_ACTION',
      'Yalnızca teklifi alan kişi teklifi reddedebilir.',
      403,
    );

    const locked = await lockListing(tx, initial.listingId);
    assert(locked, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);

    const current = await tx.offer.findUnique({
      where: { id: initial.id },
      select: offerSelect,
    });
    assert(current, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
    assert(
      current.status === 'PENDING',
      'OFFER_NOT_PENDING',
      'Bu teklif artık reddedilemez.',
      409,
    );

    const updated = await tx.offer.update({
      where: { id: current.id },
      data: { status: 'REJECTED' },
      select: offerSelect,
    });

    await tx.conversation.update({
      where: { id: current.conversationId },
      data: { updatedAt: updated.updatedAt },
    });

    const dto = toOfferDTO(updated);
    const notification = await createNotificationRecord(tx, {
      userId: current.proposerId,
      type: 'OFFER',
      title: `${actor.displayName} talebini reddetti`,
      body: `${initial.listing.title} için talebin reddedildi.`,
      href: `/mesajlar/${current.conversationId}`,
    });

    await appendUserEvents(tx, [
      {
        userId: current.proposerId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: current.listingId,
          offer: dto,
        },
      },
      {
        userId: current.recipientId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: current.listingId,
          offer: dto,
        },
      },
      {
        userId: current.proposerId,
        type: 'notification.created',
        payload: { notification },
      },
    ]);

    return dto;
  });
}

export async function withdrawOffer(actor: Actor, offerIdInput: string): Promise<OfferDTO> {
  const offerId = offerIdSchema.parse(offerIdInput);

  return db.$transaction(async (tx) => {
    const initial = await requireMemberOffer(tx, actor, offerId);

    assert(
      initial.proposerId === actor.userId,
      'FORBIDDEN_OFFER_ACTION',
      'Yalnızca teklifi veren kişi geri çekebilir.',
      403,
    );

    const locked = await lockListing(tx, initial.listingId);
    assert(locked, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);

    const current = await tx.offer.findUnique({
      where: { id: initial.id },
      select: offerSelect,
    });
    assert(current, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
    assert(
      current.status === 'PENDING',
      'OFFER_NOT_PENDING',
      'Bu teklif artık geri çekilemez.',
      409,
    );

    const updated = await tx.offer.update({
      where: { id: current.id },
      data: { status: 'WITHDRAWN' },
      select: offerSelect,
    });

    await tx.conversation.update({
      where: { id: current.conversationId },
      data: { updatedAt: updated.updatedAt },
    });

    const dto = toOfferDTO(updated);
    const notification = await createNotificationRecord(tx, {
      userId: current.recipientId,
      type: 'OFFER',
      title: `${actor.displayName} talebini geri çekti`,
      body: `${initial.listing.title} için talep geri çekildi.`,
      href: `/mesajlar/${current.conversationId}`,
    });

    await appendUserEvents(tx, [
      {
        userId: current.proposerId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: current.listingId,
          offer: dto,
        },
      },
      {
        userId: current.recipientId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: current.listingId,
          offer: dto,
        },
      },
      {
        userId: current.recipientId,
        type: 'notification.created',
        payload: { notification },
      },
    ]);

    return dto;
  });
}

export async function cancelOffer(actor: Actor, offerIdInput: string): Promise<OfferDTO> {
  const offerId = offerIdSchema.parse(offerIdInput);

  return db.$transaction(async (tx) => {
    const initial = await requireMemberOffer(tx, actor, offerId);

    const locked = await lockListing(tx, initial.listingId);
    assert(locked, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);

    const [listing, current] = await Promise.all([
      tx.listing.findFirst({
        where: { id: initial.listingId, universityId: actor.universityId },
        select: { id: true, title: true, status: true, acceptedOfferId: true },
      }),
      tx.offer.findUnique({
        where: { id: initial.id },
        select: offerSelect,
      }),
    ]);

    assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
    assert(current, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
    assert(
      current.status === 'ACCEPTED' && listing.acceptedOfferId === current.id,
      'OFFER_NOT_ACCEPTED',
      'Yalnızca geçerli anlaşma iptal edilebilir.',
      409,
    );
    assert(
      listing.status === 'ACTIVE' || listing.status === 'RESERVED',
      'INVALID_LISTING_STATE',
      'Bu durumdaki ilanın anlaşması iptal edilemez.',
      409,
    );

    await tx.listing.update({
      where: { id: listing.id },
      data: { acceptedOfferId: null, status: 'ACTIVE' },
    });

    const canceled = await tx.offer.update({
      where: { id: current.id },
      data: { status: 'CANCELED' },
      select: offerSelect,
    });

    await tx.conversation.update({
      where: { id: current.conversationId },
      data: { updatedAt: canceled.updatedAt },
    });

    const dto = toOfferDTO(canceled);
    const otherUserId =
      current.proposerId === actor.userId ? current.recipientId : current.proposerId;

    const notification = await createNotificationRecord(tx, {
      userId: otherUserId,
      type: 'OFFER',
      title: `${actor.displayName} anlaşmayı iptal etti`,
      body: `${listing.title} için anlaşma iptal edildi.`,
      href: `/mesajlar/${current.conversationId}`,
    });

    await appendUserEvents(tx, [
      {
        userId: current.proposerId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: listing.id,
          offer: dto,
          listingStatus: 'ACTIVE',
          acceptedOfferId: null,
        },
      },
      {
        userId: current.recipientId,
        type: 'offer.updated',
        payload: {
          conversationId: current.conversationId,
          listingId: listing.id,
          offer: dto,
          listingStatus: 'ACTIVE',
          acceptedOfferId: null,
        },
      },
      {
        userId: otherUserId,
        type: 'notification.created',
        payload: { notification },
      },
    ]);

    return dto;
  });
}

const ownOffersCursorSchema = z.strictObject({
  scope: z.literal('own-offers'),
  id: offerIdSchema,
  createdAt: z.iso.datetime({ precision: 3 }),
});

function encodeOwnOffersCursor(row: { id: string; createdAt: Date }): string {
  return Buffer.from(
    JSON.stringify({
      scope: 'own-offers',
      id: row.id,
      createdAt: row.createdAt.toISOString(),
    }),
  ).toString('base64url');
}

function decodeOwnOffersCursor(
  cursor: string | undefined,
): { id: string; createdAt: Date } | null {
  if (cursor === undefined) return null;
  try {
    const buffer = Buffer.from(cursor, 'base64url');
    if (buffer.toString('base64url') === cursor) {
      const value = ownOffersCursorSchema.parse(JSON.parse(buffer.toString('utf8')));
      return { id: value.id, createdAt: new Date(value.createdAt) };
    }
  } catch {
    // Malformed cursors share one public error.
  }
  throw new AppError('INVALID_CURSOR', 'Sayfalama bilgisi geçersiz.', 400);
}

const ownOfferProfileSelect = {
  select: {
    universityId: true,
    displayName: true,
    avatar: true,
    photoId: true,
    photoStatus: true,
  },
} as const;

export async function listOwnOffers(
  actor: Actor,
  input: ListOwnOffersInput | Record<string, unknown> = {},
): Promise<OwnOffersPageDTO> {
  const { direction, limit, cursor } = listOwnOffersSchema.parse(input);
  const decodedCursor = decodeOwnOffersCursor(cursor);

  const campusScope: Prisma.OfferWhereInput = {
    listing: { universityId: actor.universityId },
  };
  const directionFilter: Prisma.OfferWhereInput =
    direction === 'incoming' ? { recipientId: actor.userId } : { proposerId: actor.userId };
  const cursorFilter: Prisma.OfferWhereInput = decodedCursor
    ? {
        OR: [
          { createdAt: { lt: decodedCursor.createdAt } },
          { createdAt: decodedCursor.createdAt, id: { lt: decodedCursor.id } },
        ],
      }
    : {};

  const [rows, incoming, outgoing, incomingPending, outgoingPending] = await Promise.all([
    db.offer.findMany({
      where: {
        ...campusScope,
        ...directionFilter,
        ...cursorFilter,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        listingId: true,
        conversationId: true,
        proposerId: true,
        recipientId: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        deliveredAt: true,
        receivedAt: true,
        listing: {
          select: {
            id: true,
            sellerId: true,
            title: true,
            status: true,
            moderationStatus: true,
            category: true,
            materialType: true,
            acceptedOfferId: true,
          },
        },
        proposer: {
          select: {
            id: true,
            profile: ownOfferProfileSelect,
          },
        },
        recipient: {
          select: {
            id: true,
            profile: ownOfferProfileSelect,
          },
        },
      },
    }),
    db.offer.count({
      where: { ...campusScope, recipientId: actor.userId },
    }),
    db.offer.count({
      where: { ...campusScope, proposerId: actor.userId },
    }),
    db.offer.count({
      where: { ...campusScope, recipientId: actor.userId, status: 'PENDING' },
    }),
    db.offer.count({
      where: { ...campusScope, proposerId: actor.userId, status: 'PENDING' },
    }),
  ]);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows.at(-1);
  const nextCursor =
    hasMore && lastRow
      ? encodeOwnOffersCursor({ id: lastRow.id, createdAt: lastRow.createdAt })
      : null;

  const items: OwnOfferItemDTO[] = pageRows.map((row) => {
    const counterpartyUser = direction === 'incoming' ? row.proposer : row.recipient;
    const counterpartyUserId = direction === 'incoming' ? row.proposerId : row.recipientId;
    const counterpartyProfile = counterpartyUser.profile;
    const sameCampusProfile =
      counterpartyProfile && counterpartyProfile.universityId === actor.universityId
        ? counterpartyProfile
        : null;

    const isPublicDetail =
      row.listing.moderationStatus === 'APPROVED' &&
      (row.listing.status === 'ACTIVE' ||
        row.listing.status === 'RESERVED' ||
        row.listing.status === 'SOLD');
    const isOwner = row.listing.sellerId === actor.userId;

    const maskedTitle = !isOwner && !isPublicDetail ? 'Artık yayında değil' : row.listing.title;
    const isAvailable = !isOwner && !isPublicDetail ? false : isPublicDetail;

    const canAccept =
      direction === 'incoming' &&
      row.status === 'PENDING' &&
      row.listing.moderationStatus === 'APPROVED' &&
      row.listing.status === 'ACTIVE' &&
      row.listing.acceptedOfferId === null;
    const canReject = direction === 'incoming' && row.status === 'PENDING';
    const canWithdraw = direction === 'outgoing' && row.status === 'PENDING';
    const canCancel =
      row.status === 'ACCEPTED' &&
      row.listing.acceptedOfferId === row.id &&
      (row.listing.status === 'ACTIVE' || row.listing.status === 'RESERVED');

    return {
      id: row.id,
      listingId: row.listingId,
      conversationId: row.conversationId,
      status: row.status,
      direction,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      receivedAt: row.receivedAt ? row.receivedAt.toISOString() : null,
      listing: {
        id: row.listing.id,
        title: maskedTitle,
        status: row.listing.status,
        moderationStatus: row.listing.moderationStatus,
        category: row.listing.category,
        materialType: row.listing.materialType,
        isAvailable,
      },
      counterparty: {
        userId: counterpartyUserId,
        displayName: resolveCampusDisplayName(counterpartyProfile, actor.universityId),
        avatar: sameCampusProfile?.avatar ?? 'CAT',
        photoUrl:
          sameCampusProfile?.photoId && sameCampusProfile.photoStatus === 'APPROVED'
            ? `/api/profiles/${counterpartyUserId}/photo?v=${sameCampusProfile.photoId}`
            : null,
      },
      canAccept,
      canReject,
      canWithdraw,
      canCancel,
    };
  });

  return {
    direction,
    items,
    nextCursor,
    counts: {
      incoming,
      outgoing,
      incomingPending,
      outgoingPending,
    },
  };
}
