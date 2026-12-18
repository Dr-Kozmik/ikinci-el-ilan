import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { appendUserEvents, getLatestUserEventSeq } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';
import {
  assertNotBlocked,
  decodeRealtimeCursor,
  encodeRealtimeCursor,
  getBlockStatus,
  isPrismaUniqueViolation,
  memberConversationSelect,
  requireMemberConversation,
  resolveCampusDisplayName,
  unhideConversation,
  visibleMessagesWhere,
  visibleOffersWhere,
} from './access';
import {
  listConversationsSchema,
  listMessagesSchema,
  realtimeIdSchema,
  sendMessageSchema,
  type ClearConversationResultDTO,
  type ConversationDetailDTO,
  type ConversationOfferDTO,
  type ConversationPageDTO,
  type ConversationSummaryDTO,
  type ListConversationsInput,
  type ListMessagesInput,
  type MarkReadResultDTO,
  type MessageDTO,
  type MessagePageDTO,
  type SendMessageInput,
} from './contracts';

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  clientMessageId: true,
  body: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

export function toMessageDTO(row: MessageRow): MessageDTO {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    clientMessageId: row.clientMessageId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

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

function toConversationOfferDTO(row: OfferRow): ConversationOfferDTO {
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

function toListingSummary(listing: {
  id: string;
  title: string;
  priceKurus: number;
  priceMode: ConversationSummaryDTO['listing']['priceMode'];
  status: ConversationSummaryDTO['listing']['status'];
  sellerId: string;
  acceptedOfferId: string | null;
  images: { id: string }[];
}) {
  const firstImage = listing.images[0];
  return {
    id: listing.id,
    title: listing.title,
    priceKurus: listing.priceKurus,
    priceMode: listing.priceMode,
    status: listing.status,
    sellerId: listing.sellerId,
    acceptedOfferId: listing.acceptedOfferId,
    imageUrl: firstImage ? `/api/images/${firstImage.id}` : null,
  };
}

export async function createOrGetConversation(
  actor: Actor,
  listingIdInput: string,
): Promise<{ id: string }> {
  const listingId = realtimeIdSchema.parse(listingIdInput);

  try {
    return await db.$transaction(async (tx) => {
      const listing = await tx.listing.findFirst({
        where: { id: listingId, universityId: actor.universityId },
        select: { id: true, sellerId: true, status: true, moderationStatus: true },
      });
      assert(listing, 'LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
      assert(
        listing.sellerId !== actor.userId,
        'SELF_CONVERSATION',
        'Kendi ilanın için sohbet başlatamazsın.',
        400,
      );

      const existing = await tx.conversation.findUnique({
        where: { listingId_buyerId: { listingId, buyerId: actor.userId } },
        select: { id: true },
      });
      if (existing) {
        return { id: existing.id };
      }

      if (
        listing.moderationStatus === 'PENDING' ||
        listing.moderationStatus === 'REJECTED' ||
        listing.moderationStatus === 'REMOVED'
      ) {
        throw new AppError(
          'LISTING_NOT_APPROVED',
          'Bu ilan için şu anda sohbet başlatılamaz.',
          409,
        );
      }

      if (
        listing.status === 'DRAFT' ||
        listing.status === 'HIDDEN' ||
        listing.status === 'ARCHIVED' ||
        listing.status === 'DELETED'
      ) {
        throw new AppError('LISTING_NOT_FOUND', 'İlan bulunamadı.', 404);
      }

      assert(
        listing.moderationStatus === 'APPROVED',
        'LISTING_NOT_APPROVED',
        'Bu ilan için şu anda sohbet başlatılamaz.',
        409,
      );

      assert(
        listing.status === 'ACTIVE',
        'LISTING_NOT_ACTIVE',
        'Bu ilan için yeni sohbet başlatılamaz.',
        409,
      );

      await assertNotBlocked(tx, actor.userId, listing.sellerId);

      const created = await tx.conversation.create({
        data: {
          listingId: listing.id,
          buyerId: actor.userId,
          members: {
            createMany: {
              data: [{ userId: actor.userId }, { userId: listing.sellerId }],
            },
          },
        },
        select: { id: true },
      });

      return { id: created.id };
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      const existing = await db.conversation.findUnique({
        where: { listingId_buyerId: { listingId, buyerId: actor.userId } },
        select: { id: true },
      });
      if (existing) return { id: existing.id };
    }
    throw error;
  }
}

export async function listConversations(
  actor: Actor,
  input: ListConversationsInput = {},
): Promise<ConversationPageDTO> {
  const { limit, cursor } = listConversationsSchema.parse(input);
  const boundary = decodeRealtimeCursor(cursor, 'conversations');

  const rows = await db.conversation.findMany({
    where: {
      listing: { universityId: actor.universityId },
      // Conversations the actor deleted stay out of the inbox until a new message or request arrives (ADR-019).
      members: { some: { userId: actor.userId, hiddenAt: null } },
      OR: boundary
        ? [
            { updatedAt: { lt: boundary.date } },
            { updatedAt: boundary.date, id: { lt: boundary.id } },
          ]
        : undefined,
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      ...memberConversationSelect,
      messages: {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { id: true, senderId: true, body: true, createdAt: true },
      },
    },
  });

  const page = rows.slice(0, limit);

  const items: ConversationSummaryDTO[] = await Promise.all(
    page.map(async (row) => {
      const isBuyer = row.buyerId === actor.userId;
      const otherUserId = isBuyer ? row.listing.sellerId : row.buyerId;
      const otherProfile = isBuyer ? row.listing.seller.profile : row.buyer.profile;
      const actorMember = row.members.find((m) => m.userId === actor.userId);
      const clearedAt = actorMember?.clearedAt ?? null;
      const newest = row.messages[0] ?? null;
      // Only the newest message is loaded; if the actor cleared after it, nothing is left to preview.
      const lastMessage = newest && (!clearedAt || newest.createdAt > clearedAt) ? newest : null;

      let unreadCount = 0;
      if (lastMessage && actorMember?.lastReadMessageId !== lastMessage.id) {
        const lastRead = actorMember?.lastReadMessage ?? null;
        unreadCount = await db.message.count({
          where: {
            conversationId: row.id,
            senderId: { not: actor.userId },
            ...visibleMessagesWhere(clearedAt),
            ...(lastRead
              ? {
                  OR: [
                    { createdAt: { gt: lastRead.createdAt } },
                    { createdAt: lastRead.createdAt, id: { gt: lastRead.id } },
                  ],
                }
              : {}),
          },
        });
      }

      return {
        id: row.id,
        updatedAt: row.updatedAt.toISOString(),
        listing: toListingSummary(row.listing),
        otherUser: {
          id: otherUserId,
          displayName: resolveCampusDisplayName(otherProfile, actor.universityId),
          avatar: otherProfile?.avatar ?? 'CAT',
        },
        lastMessage: lastMessage
          ? {
              id: lastMessage.id,
              senderId: lastMessage.senderId,
              body: lastMessage.body,
              createdAt: lastMessage.createdAt.toISOString(),
            }
          : null,
        unreadCount,
      };
    }),
  );

  const lastRow = page[page.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && lastRow
        ? encodeRealtimeCursor('conversations', { id: lastRow.id, date: lastRow.updatedAt })
        : null,
  };
}

export async function getConversation(actor: Actor, id: string): Promise<ConversationDetailDTO> {
  const conversationId = realtimeIdSchema.parse(id);
  const { conversation, otherUserId, otherDisplayName, otherAvatar, actorMember } =
    await requireMemberConversation(db, actor, conversationId);

  const initialMessageLimit = 50;

  const [blockStatus, recentMessagesDesc, offers, latestEventSeq] = await Promise.all([
    getBlockStatus(db, actor.userId, otherUserId),
    db.message.findMany({
      where: { conversationId, ...visibleMessagesWhere(actorMember.clearedAt) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: initialMessageLimit + 1,
      select: messageSelect,
    }),
    db.offer.findMany({
      where: { conversationId, ...visibleOffersWhere(actorMember.clearedAt) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: offerSelect,
    }),
    getLatestUserEventSeq(actor.userId),
  ]);

  const hasOlder = recentMessagesDesc.length > initialMessageLimit;
  const pageAsc = recentMessagesDesc.slice(0, initialMessageLimit).reverse();
  const oldest = pageAsc[0];

  return {
    id: conversation.id,
    currentUserId: actor.userId,
    listing: toListingSummary(conversation.listing),
    otherUser: {
      id: otherUserId,
      displayName: otherDisplayName,
      avatar: otherAvatar,
    },
    isBlocked: blockStatus.isBlocked,
    blockedByMe: blockStatus.blockedByA,
    lastReadMessageId: actorMember.lastReadMessageId,
    messages: pageAsc.map(toMessageDTO),
    offers: offers.map(toConversationOfferDTO),
    nextCursor:
      hasOlder && oldest
        ? encodeRealtimeCursor('messages', { id: oldest.id, date: oldest.createdAt })
        : null,
    latestEventSeq,
  };
}

export async function listMessages(
  actor: Actor,
  conversationIdInput: string,
  input: ListMessagesInput = {},
): Promise<MessagePageDTO> {
  const conversationId = realtimeIdSchema.parse(conversationIdInput);
  const parsed = listMessagesSchema.parse(input);
  const boundary = decodeRealtimeCursor(parsed.before ?? parsed.cursor, 'messages');

  const { actorMember } = await requireMemberConversation(db, actor, conversationId);

  const rowsDesc = await db.message.findMany({
    where: {
      conversationId,
      ...visibleMessagesWhere(actorMember.clearedAt),
      OR: boundary
        ? [
            { createdAt: { lt: boundary.date } },
            { createdAt: boundary.date, id: { lt: boundary.id } },
          ]
        : undefined,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: parsed.limit + 1,
    select: messageSelect,
  });

  const hasOlder = rowsDesc.length > parsed.limit;
  const pageAsc = rowsDesc.slice(0, parsed.limit).reverse();
  const oldest = pageAsc[0];

  return {
    items: pageAsc.map(toMessageDTO),
    nextCursor:
      hasOlder && oldest
        ? encodeRealtimeCursor('messages', { id: oldest.id, date: oldest.createdAt })
        : null,
  };
}

export async function sendMessage(
  actor: Actor,
  conversationIdInput: string,
  input: SendMessageInput,
): Promise<MessageDTO> {
  const conversationId = realtimeIdSchema.parse(conversationIdInput);
  const { body, clientMessageId } = sendMessageSchema.parse(input);
  await enforceRateLimit(RATE_LIMITS.message, actor.userId);

  try {
    return await db.$transaction(async (tx) => {
      const { conversation, otherUserId } = await requireMemberConversation(
        tx,
        actor,
        conversationId,
      );

      const existing = await tx.message.findUnique({
        where: {
          conversationId_senderId_clientMessageId: {
            conversationId,
            senderId: actor.userId,
            clientMessageId,
          },
        },
        select: messageSelect,
      });
      if (existing) {
        return toMessageDTO(existing);
      }

      assert(
        conversation.listing.status !== 'DELETED',
        'LISTING_DELETED',
        'Bu ilan sahibi tarafından kaldırıldığı için mesaj gönderilemiyor.',
        409,
      );
      assert(
        conversation.listing.status !== 'HIDDEN' && conversation.listing.moderationStatus !== 'REMOVED',
        'LISTING_UNAVAILABLE',
        'Bu ilan erişime kapatıldığı için mesaj gönderilemiyor.',
        409,
      );

      await assertNotBlocked(tx, actor.userId, otherUserId);

      const created = await tx.message.create({
        data: {
          conversationId,
          senderId: actor.userId,
          clientMessageId,
          body,
        },
        select: messageSelect,
      });

      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: created.createdAt },
      });
      await unhideConversation(tx, conversationId);

      await tx.conversationMember.update({
        where: {
          conversationId_userId: {
            conversationId,
            userId: actor.userId,
          },
        },
        data: { lastReadMessageId: created.id },
      });

      const dto = toMessageDTO(created);
      const preview = body.length > 140 ? `${body.slice(0, 137)}…` : body;
      const notification = await createNotificationRecord(tx, {
        userId: otherUserId,
        type: 'MESSAGE',
        title: `${actor.displayName} yeni mesaj gönderdi`,
        body: preview,
        href: `/mesajlar/${conversationId}`,
      });

      await appendUserEvents(tx, [
        {
          userId: actor.userId,
          type: 'message.created',
          payload: { conversationId, message: dto },
        },
        {
          userId: otherUserId,
          type: 'message.created',
          payload: { conversationId, message: dto },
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
      const existing = await db.message.findUnique({
        where: {
          conversationId_senderId_clientMessageId: {
            conversationId,
            senderId: actor.userId,
            clientMessageId,
          },
        },
        select: messageSelect,
      });
      if (existing) return toMessageDTO(existing);
    }
    throw error;
  }
}

export async function markRead(
  actor: Actor,
  conversationIdInput: string,
  lastMessageIdInput: string,
): Promise<MarkReadResultDTO> {
  const conversationId = realtimeIdSchema.parse(conversationIdInput);
  const lastMessageId = realtimeIdSchema.parse(lastMessageIdInput);

  return db.$transaction(async (tx) => {
    const { actorMember } = await requireMemberConversation(tx, actor, conversationId);

    const target = await tx.message.findFirst({
      where: { id: lastMessageId, conversationId },
      select: { id: true, createdAt: true },
    });
    assert(target, 'MESSAGE_NOT_FOUND', 'Mesaj bulunamadı.', 404);

    const currentRead = actorMember.lastReadMessage;
    if (currentRead) {
      const alreadyAtOrPast =
        currentRead.createdAt.getTime() > target.createdAt.getTime() ||
        (currentRead.createdAt.getTime() === target.createdAt.getTime() &&
          currentRead.id >= target.id);
      if (alreadyAtOrPast) {
        return {
          conversationId,
          lastReadMessageId: currentRead.id,
        };
      }
    }

    await tx.conversationMember.update({
      where: {
        conversationId_userId: {
          conversationId,
          userId: actor.userId,
        },
      },
      data: { lastReadMessageId: target.id },
    });

    await appendUserEvents(tx, [
      {
        userId: actor.userId,
        type: 'conversation.read',
        payload: {
          conversationId,
          userId: actor.userId,
          lastReadMessageId: target.id,
        },
      },
    ]);

    return {
      conversationId,
      lastReadMessageId: target.id,
    };
  });
}

/**
 * "Sohbeti sil" (ADR-019): deletes the conversation for the actor only. Messages up to now are hidden for them,
 * the conversation leaves their inbox, its unread counters and notifications are reset. The other member keeps
 * the full history, and report-bound moderation still reads everything. A later message or request brings the
 * conversation back with only the newer messages.
 */
export async function clearConversation(
  actor: Actor,
  conversationIdInput: string,
): Promise<ClearConversationResultDTO> {
  const conversationId = realtimeIdSchema.parse(conversationIdInput);
  await enforceRateLimit(RATE_LIMITS.conversationClear, actor.userId);

  return db.$transaction(async (tx) => {
    await requireMemberConversation(tx, actor, conversationId);

    const newest = await tx.message.findFirst({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, createdAt: true },
    });
    const now = new Date();
    const clearedAt = newest && newest.createdAt > now ? newest.createdAt : now;

    await tx.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId: actor.userId } },
      data: {
        clearedAt,
        hiddenAt: now,
        ...(newest ? { lastReadMessageId: newest.id } : {}),
      },
    });

    const unread = await tx.notification.findMany({
      where: { userId: actor.userId, readAt: null, href: `/mesajlar/${conversationId}` },
      select: { id: true },
    });
    if (unread.length > 0) {
      await tx.notification.updateMany({
        where: { id: { in: unread.map((row) => row.id) } },
        data: { readAt: now },
      });
    }

    await appendUserEvents(tx, [
      {
        userId: actor.userId,
        type: 'conversation.cleared',
        payload: { conversationId, clearedAt: clearedAt.toISOString() },
      },
      ...unread.map((row) => ({
        userId: actor.userId,
        type: 'notification.read' as const,
        payload: { notificationId: row.id, readAt: now.toISOString() },
      })),
    ]);

    return { conversationId, clearedAt: clearedAt.toISOString() };
  });
}
