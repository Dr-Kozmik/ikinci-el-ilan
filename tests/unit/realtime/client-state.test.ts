import { describe, expect, it } from 'vitest';
import {
  applyChatEvent,
  applyNotificationEvent,
  applyOptimisticMessage,
  buildUnifiedTimeline,
  compareSeq,
  computeBackoffMs,
  markOptimisticMessageFailed,
  markOptimisticMessageRetrying,
  mergeMessages,
  mergeOffers,
  reconcileSentMessage,
  toClientMessage,
  type ChatTimelineState,
  type NotificationListState,
} from '@/features/events/client-state';
import type { AnyUserEventDTO } from '@/features/events/contracts';

const CLIENT_MSG_1 = '550e8400-e29b-41d4-a716-446655440001';
const CLIENT_MSG_2 = '550e8400-e29b-41d4-a716-446655440002';
const CLIENT_OFFER_1 = '550e8400-e29b-41d4-a716-446655440010';
const CLIENT_OFFER_2 = '550e8400-e29b-41d4-a716-446655440011';

function makeBaseChatState(): ChatTimelineState {
  return {
    conversationId: 'conv_1',
    listingId: 'list_1',
    messages: [],
    offers: [],
    listingStatus: 'ACTIVE',
    acceptedOfferId: null,
    lastEventSeq: '5',
  };
}

describe('realtime client state reducer & dedupe logic', () => {
  it('compares BigInt event sequences safely beyond Number.MAX_SAFE_INTEGER', () => {
    expect(compareSeq('9007199254740993', '9007199254740992')).toBe(1);
    expect(compareSeq('10', '9')).toBe(1);
    expect(compareSeq('5', '5')).toBe(0);
    expect(compareSeq('0', '1')).toBe(-1);
  });

  it('computes exponential reconnect backoff with cap', () => {
    expect(computeBackoffMs(1)).toBe(1000);
    expect(computeBackoffMs(2)).toBe(2000);
    expect(computeBackoffMs(3)).toBe(4000);
    expect(computeBackoffMs(6)).toBe(30000);
    expect(computeBackoffMs(10)).toBe(30000);
  });

  it('deduplicates optimistic messages when reconciled via HTTP or SSE', () => {
    let state = makeBaseChatState();
    state = applyOptimisticMessage(state, {
      clientMessageId: CLIENT_MSG_1,
      senderId: 'buyer_1',
      body: 'Merhaba, kitap hala uygun mu?',
      createdAt: '2026-12-04T10:00:00.000Z',
    });

    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].deliveryStatus).toBe('pending');
    expect(state.messages[0].id).toBe(`optimistic:${CLIENT_MSG_1}`);

    // Simulate transient failure and retry
    state = markOptimisticMessageFailed(state, CLIENT_MSG_1, 'Bağlantı koptu');
    expect(state.messages[0].deliveryStatus).toBe('failed');
    expect(state.messages[0].errorMessage).toBe('Bağlantı koptu');

    state = markOptimisticMessageRetrying(state, CLIENT_MSG_1);
    expect(state.messages[0].deliveryStatus).toBe('pending');
    expect(state.messages[0].errorMessage).toBeUndefined();

    // SSE delivers canonical server message before HTTP response resolves
    const sseEvent: AnyUserEventDTO = {
      id: 'ev_6',
      seq: '6',
      type: 'message.created',
      createdAt: '2026-12-04T10:00:01.000Z',
      payload: {
        conversationId: 'conv_1',
        message: {
          id: 'msg_server_1',
          conversationId: 'conv_1',
          senderId: 'buyer_1',
          clientMessageId: CLIENT_MSG_1,
          body: 'Merhaba, kitap hala uygun mu?',
          createdAt: '2026-12-04T10:00:01.000Z',
        },
      },
    };
    state = applyChatEvent(state, sseEvent);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].id).toBe('msg_server_1');
    expect(state.messages[0].deliveryStatus).toBe('sent');
    expect(state.lastEventSeq).toBe('6');

    // HTTP response arrives afterward with the same server message -> stays deduplicated
    state = reconcileSentMessage(state, sseEvent.payload.message);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].id).toBe('msg_server_1');
  });

  it('ignores duplicate or stale events and keeps messages from distinct senders separate', () => {
    const first = toClientMessage({
      id: 'msg_1',
      conversationId: 'conv_1',
      senderId: 'buyer_1',
      clientMessageId: CLIENT_MSG_1,
      body: 'İlk mesaj',
      createdAt: '2026-12-04T10:00:00.000Z',
    });
    const sameClientKeyDifferentSender = toClientMessage({
      id: 'msg_2',
      conversationId: 'conv_1',
      senderId: 'seller_1',
      clientMessageId: CLIENT_MSG_1,
      body: 'Farklı gönderen',
      createdAt: '2026-12-04T10:00:02.000Z',
    });
    const merged = mergeMessages([first], [first, sameClientKeyDifferentSender]);
    expect(merged.map((m) => m.id)).toEqual(['msg_1', 'msg_2']);

    // Stale seq <= lastEventSeq (5) is ignored
    const base = makeBaseChatState();
    const staleEvent: AnyUserEventDTO = {
      id: 'ev_4',
      seq: '4',
      type: 'message.created',
      createdAt: '2026-12-04T09:59:00.000Z',
      payload: {
        conversationId: 'conv_1',
        message: {
          id: 'msg_old',
          conversationId: 'conv_1',
          senderId: 'seller_1',
          clientMessageId: CLIENT_MSG_2,
          body: 'Eski',
          createdAt: '2026-12-04T09:59:00.000Z',
        },
      },
    };
    const afterStale = applyChatEvent(base, staleEvent);
    expect(afterStale).toBe(base);
  });

  it('merges offers, marks superseded counteroffers, updates acceptance, and builds unified timeline', () => {
    let state = makeBaseChatState();

    const offer1 = {
      id: 'offer_1',
      listingId: 'list_1',
      conversationId: 'conv_1',
      proposerId: 'buyer_1',
      recipientId: 'seller_1',
      amountKurus: 40000,
      clientOfferId: CLIENT_OFFER_1,
      previousOfferId: null,
      status: 'PENDING' as const,
      createdAt: '2026-12-04T10:01:00.000Z',
      updatedAt: '2026-12-04T10:01:00.000Z',
    };

    const offer2 = {
      id: 'offer_2',
      listingId: 'list_1',
      conversationId: 'conv_1',
      proposerId: 'seller_1',
      recipientId: 'buyer_1',
      amountKurus: 45000,
      clientOfferId: CLIENT_OFFER_2,
      previousOfferId: 'offer_1',
      status: 'PENDING' as const,
      createdAt: '2026-12-04T10:03:00.000Z',
      updatedAt: '2026-12-04T10:03:00.000Z',
    };

    state = applyChatEvent(state, {
      id: 'ev_6',
      seq: '6',
      type: 'offer.created',
      createdAt: offer1.createdAt,
      payload: { conversationId: 'conv_1', listingId: 'list_1', offer: offer1 },
    });

    state = applyChatEvent(state, {
      id: 'ev_7',
      seq: '7',
      type: 'message.created',
      createdAt: '2026-12-04T10:02:00.000Z',
      payload: {
        conversationId: 'conv_1',
        message: {
          id: 'msg_mid',
          conversationId: 'conv_1',
          senderId: 'seller_1',
          clientMessageId: CLIENT_MSG_2,
          body: '450 TL olur mu?',
          createdAt: '2026-12-04T10:02:00.000Z',
        },
      },
    });

    state = applyChatEvent(state, {
      id: 'ev_8',
      seq: '8',
      type: 'offer.created',
      createdAt: offer2.createdAt,
      payload: {
        conversationId: 'conv_1',
        listingId: 'list_1',
        offer: offer2,
        supersededOfferId: 'offer_1',
      },
    });

    expect(state.offers.find((o) => o.id === 'offer_1')?.status).toBe('SUPERSEDED');
    expect(state.offers.find((o) => o.id === 'offer_2')?.status).toBe('PENDING');

    state = applyChatEvent(state, {
      id: 'ev_9',
      seq: '9',
      type: 'offer.updated',
      createdAt: '2026-12-04T10:04:00.000Z',
      payload: {
        conversationId: 'conv_1',
        listingId: 'list_1',
        offer: { ...offer2, status: 'ACCEPTED', updatedAt: '2026-12-04T10:04:00.000Z' },
        listingStatus: 'ACTIVE',
        acceptedOfferId: 'offer_2',
      },
    });

    expect(state.acceptedOfferId).toBe('offer_2');
    expect(state.offers.find((o) => o.id === 'offer_2')?.status).toBe('ACCEPTED');

    const timeline = buildUnifiedTimeline(state.messages, state.offers);
    expect(timeline.map((item) => item.key)).toEqual([
      'offer:offer_1',
      'msg:msg_mid',
      'offer:offer_2',
    ]);

    // Merge offers does not overwrite newer update with older snapshot
    const stable = mergeOffers(state.offers, [offer2]);
    expect(stable.find((o) => o.id === 'offer_2')?.status).toBe('ACCEPTED');

    // Listing state updates propagate into chat state, and other listings are ignored
    state = applyChatEvent(state, {
      id: 'ev_10',
      seq: '10',
      type: 'listing.updated',
      createdAt: '2026-12-04T10:05:00.000Z',
      payload: {
        listingId: 'other_listing',
        status: 'SOLD',
        acceptedOfferId: null,
      },
    });
    expect(state.listingStatus).toBe('ACTIVE');
    expect(state.acceptedOfferId).toBe('offer_2');

    state = applyChatEvent(state, {
      id: 'ev_11',
      seq: '11',
      type: 'listing.updated',
      createdAt: '2026-12-04T10:06:00.000Z',
      payload: {
        listingId: 'list_1',
        status: 'RESERVED',
        acceptedOfferId: 'offer_2',
      },
    });
    expect(state.listingStatus).toBe('RESERVED');
    expect(state.acceptedOfferId).toBe('offer_2');

    state = applyChatEvent(state, {
      id: 'ev_12',
      seq: '12',
      type: 'listing.updated',
      createdAt: '2026-12-04T10:07:00.000Z',
      payload: {
        listingId: 'list_1',
        status: 'ACTIVE',
        acceptedOfferId: null,
        canceledOfferId: 'offer_2',
      },
    });
    expect(state.listingStatus).toBe('ACTIVE');
    expect(state.acceptedOfferId).toBeNull();
    expect(state.offers.find((o) => o.id === 'offer_2')?.status).toBe('CANCELED');
  });

  it('reduces notification created, single read, and mark-all-read events accurately', () => {
    let state: NotificationListState = {
      items: [],
      unreadCount: 0,
      lastEventSeq: '0',
    };

    const notif1 = {
      id: 'n_1',
      type: 'MESSAGE' as const,
      title: 'Yeni mesaj',
      body: 'Merhaba',
      href: '/mesajlar/conv_1',
      readAt: null,
      createdAt: '2026-12-04T10:00:00.000Z',
    };
    const notif2 = {
      id: 'n_2',
      type: 'OFFER' as const,
      title: 'Yeni teklif',
      body: '450 TL',
      href: '/mesajlar/conv_1',
      readAt: null,
      createdAt: '2026-12-04T10:01:00.000Z',
    };

    state = applyNotificationEvent(state, {
      id: 'ev_1',
      seq: '1',
      type: 'notification.created',
      createdAt: notif1.createdAt,
      payload: { notification: notif1 },
    });
    state = applyNotificationEvent(state, {
      id: 'ev_2',
      seq: '2',
      type: 'notification.created',
      createdAt: notif2.createdAt,
      payload: { notification: notif2 },
    });
    expect(state.items.map((n) => n.id)).toEqual(['n_2', 'n_1']);
    expect(state.unreadCount).toBe(2);

    // Duplicate notification id with higher seq does not double count
    state = applyNotificationEvent(state, {
      id: 'ev_3',
      seq: '3',
      type: 'notification.created',
      createdAt: notif2.createdAt,
      payload: { notification: notif2 },
    });
    expect(state.items).toHaveLength(2);
    expect(state.unreadCount).toBe(2);

    // Single read
    state = applyNotificationEvent(state, {
      id: 'ev_4',
      seq: '4',
      type: 'notification.read',
      createdAt: '2026-12-04T10:02:00.000Z',
      payload: { notificationId: 'n_1', readAt: '2026-12-04T10:02:00.000Z' },
    });
    expect(state.unreadCount).toBe(1);
    expect(state.items.find((n) => n.id === 'n_1')?.readAt).toBe(
      '2026-12-04T10:02:00.000Z',
    );

    // Mark all read
    state = applyNotificationEvent(state, {
      id: 'ev_5',
      seq: '5',
      type: 'notification.read',
      createdAt: '2026-12-04T10:03:00.000Z',
      payload: { all: true, readAt: '2026-12-04T10:03:00.000Z' },
    });
    expect(state.unreadCount).toBe(0);
    expect(state.items.every((n) => n.readAt !== null)).toBe(true);
  });
});
