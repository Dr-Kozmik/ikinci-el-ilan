import type { ListingStatus } from '@/generated/prisma/client';
import type {
  ConversationOfferDTO,
  MessageDTO,
} from '@/features/conversations/contracts';
import type { NotificationDTO } from '@/features/notifications/contracts';
import type { AnyUserEventDTO } from './contracts';

export type MessageDeliveryStatus = 'sent' | 'pending' | 'failed';

export type ClientMessage = MessageDTO & {
  deliveryStatus: MessageDeliveryStatus;
  errorMessage?: string;
};

export type ChatTimelineState = {
  conversationId: string;
  listingId?: string;
  messages: ClientMessage[];
  offers: ConversationOfferDTO[];
  listingStatus: ListingStatus;
  acceptedOfferId: string | null;
  lastEventSeq: string;
};

export type UnifiedTimelineItem =
  | { kind: 'message'; key: string; createdAt: string; item: ClientMessage }
  | { kind: 'offer'; key: string; createdAt: string; item: ConversationOfferDTO };

export type NotificationListState = {
  items: NotificationDTO[];
  unreadCount: number;
  lastEventSeq: string;
};

export function compareSeq(a: string, b: string): number {
  const left = BigInt(a || '0');
  const right = BigInt(b || '0');
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function maxSeq(a: string, b: string): string {
  return compareSeq(a, b) >= 0 ? a : b;
}

export function computeBackoffMs(
  attempt: number,
  baseMs = 1000,
  maxMs = 30000,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const delay = baseMs * 2 ** (safeAttempt - 1);
  return Math.min(delay, maxMs);
}

function compareChronological(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
): number {
  const timeCmp = a.createdAt.localeCompare(b.createdAt);
  if (timeCmp !== 0) return timeCmp;
  return a.id.localeCompare(b.id);
}

export function toClientMessage(
  message: MessageDTO,
  deliveryStatus: MessageDeliveryStatus = 'sent',
): ClientMessage {
  return {
    ...message,
    deliveryStatus,
  };
}

/**
 * Merges and deduplicates messages by both server `id` and `(senderId, clientMessageId)`.
 * Canonical server messages (`sent`) always win over optimistic (`pending` / `failed`) entries.
 */
export function mergeMessages(
  existing: readonly ClientMessage[],
  incoming: readonly ClientMessage[],
): ClientMessage[] {
  const byId = new Map<string, ClientMessage>();
  const byClientKey = new Map<string, string>();

  const upsert = (candidate: ClientMessage) => {
    const clientKey = `${candidate.senderId}:${candidate.clientMessageId}`;
    const existingIdForClientKey = byClientKey.get(clientKey);

    if (existingIdForClientKey && existingIdForClientKey !== candidate.id) {
      const prev = byId.get(existingIdForClientKey);
      if (prev) {
        // Prefer canonical server message over optimistic placeholder.
        if (prev.deliveryStatus === 'sent' && candidate.deliveryStatus !== 'sent') {
          return;
        }
        byId.delete(existingIdForClientKey);
      }
    }

    const prevById = byId.get(candidate.id);
    if (prevById && prevById.deliveryStatus === 'sent' && candidate.deliveryStatus !== 'sent') {
      return;
    }

    byId.set(candidate.id, candidate);
    byClientKey.set(clientKey, candidate.id);
  };

  for (const msg of existing) upsert(msg);
  for (const msg of incoming) upsert(msg);

  return [...byId.values()].sort(compareChronological);
}

/**
 * Merges offers by `id`, optionally marking a superseded offer immediately.
 */
export function mergeOffers(
  existing: readonly ConversationOfferDTO[],
  incoming: readonly ConversationOfferDTO[],
  supersededOfferId?: string | null,
): ConversationOfferDTO[] {
  const byId = new Map<string, ConversationOfferDTO>();

  for (const offer of existing) {
    byId.set(offer.id, offer);
  }

  for (const offer of incoming) {
    const prev = byId.get(offer.id);
    if (!prev || offer.updatedAt >= prev.updatedAt) {
      byId.set(offer.id, offer);
    }
  }

  if (supersededOfferId) {
    const prev = byId.get(supersededOfferId);
    if (prev && prev.status === 'PENDING') {
      byId.set(supersededOfferId, { ...prev, status: 'SUPERSEDED' });
    }
  }

  return [...byId.values()].sort(compareChronological);
}

export function applyOptimisticMessage(
  state: ChatTimelineState,
  input: {
    clientMessageId: string;
    senderId: string;
    body: string;
    createdAt?: string;
  },
): ChatTimelineState {
  const optimistic: ClientMessage = {
    id: `optimistic:${input.clientMessageId}`,
    conversationId: state.conversationId,
    senderId: input.senderId,
    clientMessageId: input.clientMessageId,
    body: input.body,
    createdAt: input.createdAt ?? new Date().toISOString(),
    deliveryStatus: 'pending',
  };
  return {
    ...state,
    messages: mergeMessages(state.messages, [optimistic]),
  };
}

export function markOptimisticMessageFailed(
  state: ChatTimelineState,
  clientMessageId: string,
  errorMessage: string,
): ChatTimelineState {
  return {
    ...state,
    messages: state.messages.map((msg) =>
      msg.clientMessageId === clientMessageId && msg.deliveryStatus !== 'sent'
        ? { ...msg, deliveryStatus: 'failed', errorMessage }
        : msg,
    ),
  };
}

export function markOptimisticMessageRetrying(
  state: ChatTimelineState,
  clientMessageId: string,
): ChatTimelineState {
  return {
    ...state,
    messages: state.messages.map((msg) =>
      msg.clientMessageId === clientMessageId && msg.deliveryStatus !== 'sent'
        ? { ...msg, deliveryStatus: 'pending', errorMessage: undefined }
        : msg,
    ),
  };
}

export function reconcileSentMessage(
  state: ChatTimelineState,
  serverMessage: MessageDTO,
): ChatTimelineState {
  return {
    ...state,
    messages: mergeMessages(state.messages, [toClientMessage(serverMessage, 'sent')]),
  };
}

export function applyChatEvent(
  state: ChatTimelineState,
  event: AnyUserEventDTO,
): ChatTimelineState {
  if (compareSeq(event.seq, state.lastEventSeq) <= 0) {
    return state;
  }

  const nextSeq = event.seq;

  switch (event.type) {
    case 'message.created': {
      if (event.payload.conversationId !== state.conversationId) {
        return { ...state, lastEventSeq: nextSeq };
      }
      return {
        ...state,
        lastEventSeq: nextSeq,
        messages: mergeMessages(state.messages, [
          toClientMessage(event.payload.message, 'sent'),
        ]),
      };
    }

    case 'offer.created': {
      if (event.payload.conversationId !== state.conversationId) {
        return { ...state, lastEventSeq: nextSeq };
      }
      return {
        ...state,
        lastEventSeq: nextSeq,
        offers: mergeOffers(
          state.offers,
          [event.payload.offer],
          event.payload.supersededOfferId,
        ),
      };
    }

    case 'offer.updated': {
      if (event.payload.conversationId !== state.conversationId) {
        return { ...state, lastEventSeq: nextSeq };
      }
      return {
        ...state,
        lastEventSeq: nextSeq,
        offers: mergeOffers(state.offers, [event.payload.offer]),
        listingStatus: event.payload.listingStatus ?? state.listingStatus,
        acceptedOfferId:
          event.payload.acceptedOfferId !== undefined
            ? event.payload.acceptedOfferId
            : state.acceptedOfferId,
      };
    }

    case 'listing.updated': {
      if (!state.listingId || event.payload.listingId !== state.listingId) {
        return { ...state, lastEventSeq: nextSeq };
      }
      const canceledOfferId = event.payload.canceledOfferId;
      return {
        ...state,
        lastEventSeq: nextSeq,
        listingStatus: event.payload.status,
        acceptedOfferId: event.payload.acceptedOfferId,
        offers: canceledOfferId
          ? state.offers.map((offer) =>
              offer.id === canceledOfferId && offer.status === 'ACCEPTED'
                ? { ...offer, status: 'CANCELED' }
                : offer,
            )
          : state.offers,
      };
    }

    default:
      return { ...state, lastEventSeq: nextSeq };
  }
}

export function buildUnifiedTimeline(
  messages: readonly ClientMessage[],
  offers: readonly ConversationOfferDTO[],
): UnifiedTimelineItem[] {
  const combined: UnifiedTimelineItem[] = [
    ...messages.map((item) => ({
      kind: 'message' as const,
      key: `msg:${item.id}`,
      createdAt: item.createdAt,
      item,
    })),
    ...offers.map((item) => ({
      kind: 'offer' as const,
      key: `offer:${item.id}`,
      createdAt: item.createdAt,
      item,
    })),
  ];

  return combined.sort((a, b) => {
    const timeCmp = a.createdAt.localeCompare(b.createdAt);
    if (timeCmp !== 0) return timeCmp;
    return a.key.localeCompare(b.key);
  });
}

export function applyNotificationEvent(
  state: NotificationListState,
  event: AnyUserEventDTO,
): NotificationListState {
  if (compareSeq(event.seq, state.lastEventSeq) <= 0) {
    return state;
  }

  const nextSeq = event.seq;

  if (event.type === 'notification.created') {
    const incoming = event.payload.notification;
    if (state.items.some((item) => item.id === incoming.id)) {
      return { ...state, lastEventSeq: nextSeq };
    }
    return {
      items: [incoming, ...state.items],
      unreadCount: incoming.readAt === null ? state.unreadCount + 1 : state.unreadCount,
      lastEventSeq: nextSeq,
    };
  }

  if (event.type === 'notification.read') {
    if (event.payload.all) {
      return {
        items: state.items.map((item) =>
          item.readAt === null ? { ...item, readAt: event.payload.readAt } : item,
        ),
        unreadCount: 0,
        lastEventSeq: nextSeq,
      };
    }

    const targetId = event.payload.notificationId;
    if (!targetId) {
      return { ...state, lastEventSeq: nextSeq };
    }

    let decremented = false;
    const nextItems = state.items.map((item) => {
      if (item.id === targetId && item.readAt === null) {
        decremented = true;
        return { ...item, readAt: event.payload.readAt };
      }
      return item;
    });

    return {
      items: nextItems,
      unreadCount: decremented ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
      lastEventSeq: nextSeq,
    };
  }

  return { ...state, lastEventSeq: nextSeq };
}
