import { describe, expect, it } from 'vitest';
import {
  createConversationSchema,
  listConversationsSchema,
  listMessagesSchema,
  markReadSchema,
  sendMessageSchema,
} from '@/features/conversations/contracts';
import {
  eventCursorSchema,
  listEventsQuerySchema,
} from '@/features/events/contracts';
import { listNotificationsSchema } from '@/features/notifications/contracts';
import {
  counterOfferSchema,
  createOfferSchema,
  offerActionSchema,
} from '@/features/offers/contracts';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('realtime zod contracts', () => {
  it('validates conversation creation and pagination schemas', () => {
    expect(createConversationSchema.parse({ listingId: 'clx123_abc-1' })).toEqual({
      listingId: 'clx123_abc-1',
    });
    expect(() => createConversationSchema.parse({ listingId: '' })).toThrow();
    expect(() =>
      createConversationSchema.parse({ listingId: 'valid', extra: true }),
    ).toThrow();

    expect(listConversationsSchema.parse({})).toEqual({ limit: 20 });
    expect(listConversationsSchema.parse({ limit: '15' })).toEqual({ limit: 15 });
    expect(() => listConversationsSchema.parse({ limit: '51' })).toThrow();
    expect(() => listConversationsSchema.parse({ limit: '0' })).toThrow();

    expect(listMessagesSchema.parse({ before: 'abc_123', limit: '30' })).toEqual({
      before: 'abc_123',
      limit: 30,
    });
    expect(() => listMessagesSchema.parse({ limit: 101 })).toThrow();

    expect(markReadSchema.parse({ lastMessageId: 'msg_1' })).toEqual({
      lastMessageId: 'msg_1',
    });
  });

  it('validates sendMessage body trimming, bounds, and UUID clientMessageId', () => {
    expect(
      sendMessageSchema.parse({
        body: '   Kütüphane önünde buluşalım mı?   ',
        clientMessageId: VALID_UUID,
      }),
    ).toEqual({
      body: 'Kütüphane önünde buluşalım mı?',
      clientMessageId: VALID_UUID,
    });

    expect(() =>
      sendMessageSchema.parse({ body: '    ', clientMessageId: VALID_UUID }),
    ).toThrow();
    expect(() =>
      sendMessageSchema.parse({ body: 'a'.repeat(2001), clientMessageId: VALID_UUID }),
    ).toThrow();
    expect(() =>
      sendMessageSchema.parse({ body: 'Merhaba', clientMessageId: 'not-a-uuid' }),
    ).toThrow();
    expect(() =>
      sendMessageSchema.parse({
        body: 'Merhaba',
        clientMessageId: VALID_UUID,
        injected: 1,
      }),
    ).toThrow();
  });

  it('validates offer creation, counteroffer, and action schemas', () => {
    // ADR-013: an interest request carries no amount (0 tolerated for older clients).
    expect(createOfferSchema.parse({ clientOfferId: VALID_UUID })).toEqual({ clientOfferId: VALID_UUID });
    expect(
      createOfferSchema.parse({ amountKurus: 0, clientOfferId: VALID_UUID }),
    ).toEqual({ amountKurus: 0, clientOfferId: VALID_UUID });
    expect(() =>
      createOfferSchema.parse({ amountKurus: 40000, clientOfferId: VALID_UUID }),
    ).toThrow();
    expect(() =>
      createOfferSchema.parse({ amountKurus: -100, clientOfferId: VALID_UUID }),
    ).toThrow();
    expect(() =>
      createOfferSchema.parse({ amountKurus: 450.5, clientOfferId: VALID_UUID }),
    ).toThrow();
    expect(() =>
      createOfferSchema.parse({ clientOfferId: 'bad-id' }),
    ).toThrow();

    expect(
      counterOfferSchema.parse({ amountKurus: 45000, clientOfferId: VALID_UUID }),
    ).toEqual({ amountKurus: 45000, clientOfferId: VALID_UUID });

    expect(offerActionSchema.parse({ action: 'ACCEPT' })).toEqual({ action: 'ACCEPT' });
    expect(offerActionSchema.parse({ action: 'REJECT' })).toEqual({ action: 'REJECT' });
    expect(offerActionSchema.parse({ action: 'WITHDRAW' })).toEqual({ action: 'WITHDRAW' });
    expect(offerActionSchema.parse({ action: 'CANCEL' })).toEqual({ action: 'CANCEL' });
    expect(
      offerActionSchema.parse({
        action: 'COUNTER',
        amountKurus: 45000,
        clientOfferId: VALID_UUID,
      }),
    ).toEqual({
      action: 'COUNTER',
      amountKurus: 45000,
      clientOfferId: VALID_UUID,
    });
    expect(() => offerActionSchema.parse({ action: 'COUNTER' })).toThrow();
    expect(() => offerActionSchema.parse({ action: 'DELETE' })).toThrow();
  });

  it('validates notification and event query schemas', () => {
    expect(listNotificationsSchema.parse({})).toEqual({ limit: 20 });
    expect(
      listNotificationsSchema.parse({ type: 'OFFER', unreadOnly: 'true', limit: '10' }),
    ).toEqual({ type: 'OFFER', unreadOnly: true, limit: 10 });
    expect(() => listNotificationsSchema.parse({ type: 'INVALID' })).toThrow();

    expect(eventCursorSchema.parse('0')).toBe('0');
    expect(eventCursorSchema.parse('9223372036854775807')).toBe('9223372036854775807');
    expect(() => eventCursorSchema.parse('-1')).toThrow();
    expect(() => eventCursorSchema.parse('abc')).toThrow();

    expect(listEventsQuerySchema.parse({ after: '12', limit: '200' })).toEqual({
      after: '12',
      limit: 200,
    });
    expect(() => listEventsQuerySchema.parse({ limit: '201' })).toThrow();
  });
});
