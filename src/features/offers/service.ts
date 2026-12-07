import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { db, lockListing } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import {
  assertNotBlocked,
  formatTryFromKurus,
  isPrismaUniqueViolation,
  requireMemberConversation,
} from '@/features/conversations/access';
import { realtimeIdSchema } from '@/features/conversations/contracts';
import { appendUserEvents, type PendingUserEvent } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';
import {
  counterOfferSchema,
  createOfferSchema,
  offerIdSchema,
  type CounterOfferInput,
  type CreateOfferInput,
  type OfferDTO,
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

  if (parsed.previousOfferId) {
    const previous = await db.offer.findFirst({
      where: {
        id: parsed.previousOfferId,
        conversationId,
        conversation: {
          listing: { universityId: actor.universityId },
          members: { some: { userId: actor.userId } },
        },
      },
      select: { id: true },
    });
    assert(previous, 'OFFER_NOT_FOUND', 'Teklif bulunamadı.', 404);
    return counterOffer(actor, parsed.previousOfferId, {
      amountKurus: parsed.amountKurus,
      clientOfferId: parsed.clientOfferId,
    });
  }

  const { amountKurus, clientOfferId } = parsed;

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
        select: { id: true, title: true, status: true, acceptedOfferId: true },
      });
      assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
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

      const dto = toOfferDTO(created);
      const notification = await createNotificationRecord(tx, {
        userId: otherUserId,
        type: 'OFFER',
        title: `${actor.displayName} yeni teklif gönderdi`,
        body: `${listing.title} için ${formatTryFromKurus(amountKurus)} teklif geldi.`,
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

export async function counterOffer(
  actor: Actor,
  offerIdInput: string,
  input: CounterOfferInput,
): Promise<OfferDTO> {
  const offerId = offerIdSchema.parse(offerIdInput);
  const { amountKurus, clientOfferId } = counterOfferSchema.parse(input);
  await enforceRateLimit(RATE_LIMITS.offer, actor.userId);

  try {
    return await db.$transaction(async (tx) => {
      const initial = await requireMemberOffer(tx, actor, offerId);

      const existing = await tx.offer.findUnique({
        where: {
          conversationId_proposerId_clientOfferId: {
            conversationId: initial.conversationId,
            proposerId: actor.userId,
            clientOfferId,
          },
        },
        select: offerSelect,
      });
      if (existing) {
        return toOfferDTO(existing);
      }

      assert(
        initial.recipientId === actor.userId,
        'FORBIDDEN_OFFER_ACTION',
        'Yalnızca teklifi alan kişi karşı teklif yapabilir.',
        403,
      );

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
        listing.status === 'ACTIVE',
        'LISTING_NOT_ACTIVE',
        'Bu ilan için artık karşı teklif yapılamaz.',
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
        'OFFER_NOT_PENDING',
        'Bu teklif artık yanıtlanamaz.',
        409,
      );

      await assertNotBlocked(tx, actor.userId, current.proposerId);

      const superseded = await tx.offer.updateMany({
        where: { id: current.id, status: 'PENDING' },
        data: { status: 'SUPERSEDED' },
      });
      assert(
        superseded.count === 1,
        'OFFER_NOT_PENDING',
        'Bu teklif artık yanıtlanamaz.',
        409,
      );

      const created = await tx.offer.create({
        data: {
          listingId: listing.id,
          conversationId: current.conversationId,
          proposerId: actor.userId,
          recipientId: current.proposerId,
          amountKurus,
          clientOfferId,
          previousOfferId: current.id,
          status: 'PENDING',
        },
        select: offerSelect,
      });

      await tx.conversation.update({
        where: { id: current.conversationId },
        data: { updatedAt: created.createdAt },
      });

      const dto = toOfferDTO(created);
      const notification = await createNotificationRecord(tx, {
        userId: current.proposerId,
        type: 'OFFER',
        title: `${actor.displayName} karşı teklif gönderdi`,
        body: `${listing.title} için ${formatTryFromKurus(amountKurus)} karşı teklif geldi.`,
        href: `/mesajlar/${current.conversationId}`,
      });

      await appendUserEvents(tx, [
        {
          userId: actor.userId,
          type: 'offer.created',
          payload: {
            conversationId: current.conversationId,
            listingId: listing.id,
            offer: dto,
            supersededOfferId: current.id,
          },
        },
        {
          userId: current.proposerId,
          type: 'offer.created',
          payload: {
            conversationId: current.conversationId,
            listingId: listing.id,
            offer: dto,
            supersededOfferId: current.id,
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
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      const existing = await db.offer.findFirst({
        where: {
          proposerId: actor.userId,
          clientOfferId,
          conversation: {
            listing: { universityId: actor.universityId },
            members: { some: { userId: actor.userId } },
          },
        },
        select: offerSelect,
      });
      if (existing) return toOfferDTO(existing);
    }
    throw error;
  }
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
        title: `${actor.displayName} teklifini kabul etti`,
        body: `${listing.title} için ${formatTryFromKurus(accepted.amountKurus)} teklifinde anlaşma sağlandı.`,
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
            title: 'İlan için başka bir teklif kabul edildi',
            body: `${listing.title} ilanındaki bekleyen teklifin kapatıldı.`,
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
      title: `${actor.displayName} teklifini reddetti`,
      body: `${initial.listing.title} için ${formatTryFromKurus(current.amountKurus)} teklifin reddedildi.`,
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
      title: `${actor.displayName} teklifini geri çekti`,
      body: `${initial.listing.title} için ${formatTryFromKurus(current.amountKurus)} teklifi geri çekildi.`,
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
      body: `${listing.title} için ${formatTryFromKurus(current.amountKurus)} anlaşması iptal edildi.`,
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
