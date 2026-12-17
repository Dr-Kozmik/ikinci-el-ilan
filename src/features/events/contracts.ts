import { z } from 'zod';
import type { ListingStatus, OfferStatus } from '@/generated/prisma/client';
import type { NotificationTypeValue } from '@/features/notifications/contracts';

export const USER_EVENT_TYPES = [
  'message.created',
  'conversation.read',
  'offer.created',
  'offer.updated',
  'listing.updated',
  'notification.created',
  'notification.read',
  'conversation.cleared',
] as const;

export const userEventTypeSchema = z.enum(USER_EVENT_TYPES);
export type UserEventType = z.infer<typeof userEventTypeSchema>;

export const eventCursorSchema = z
  .string()
  .trim()
  .regex(/^\d{1,19}$/, 'Geçersiz olay imleci.');

export const listEventsQuerySchema = z.strictObject({
  after: eventCursorSchema.optional(),
  cursor: eventCursorSchema.optional(),
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(200))
    .default(200),
});

export type ListEventsQueryInput = z.input<typeof listEventsQuerySchema>;

export type EventMessagePayloadDTO = {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  body: string;
  createdAt: string;
};

export type EventOfferPayloadDTO = {
  id: string;
  listingId: string;
  conversationId: string;
  proposerId: string;
  recipientId: string;
  amountKurus: number;
  clientOfferId: string;
  previousOfferId: string | null;
  status: OfferStatus;
  createdAt: string;
  updatedAt: string;
};

export type EventNotificationPayloadDTO = {
  id: string;
  /** Includes 'FORUM' (new forum replies); no new SSE event type is needed, `notification.created` carries it. */
  type: NotificationTypeValue;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
  createdAt: string;
};

export type MessageCreatedPayload = {
  conversationId: string;
  message: EventMessagePayloadDTO;
};

export type ConversationReadPayload = {
  conversationId: string;
  userId: string;
  lastReadMessageId: string;
};

export type OfferCreatedPayload = {
  conversationId: string;
  listingId: string;
  offer: EventOfferPayloadDTO;
  supersededOfferId?: string | null;
};

export type OfferUpdatedPayload = {
  conversationId: string;
  listingId: string;
  offer: EventOfferPayloadDTO;
  listingStatus?: ListingStatus;
  acceptedOfferId?: string | null;
};

export type ListingUpdatedPayload = {
  listingId: string;
  status: ListingStatus;
  acceptedOfferId: string | null;
  canceledOfferId?: string | null;
  deliveredAt?: string | null;
  receivedAt?: string | null;
};

/** The member deleted the conversation for themselves ("Sohbeti sil", ADR-019); sent to that member only. */
export type ConversationClearedPayload = {
  conversationId: string;
  clearedAt: string;
};

export type NotificationCreatedPayload = {
  notification: EventNotificationPayloadDTO;
};

export type NotificationReadPayload = {
  notificationId?: string;
  all?: boolean;
  readAt: string;
};

export type UserEventPayloadMap = {
  'message.created': MessageCreatedPayload;
  'conversation.read': ConversationReadPayload;
  'offer.created': OfferCreatedPayload;
  'offer.updated': OfferUpdatedPayload;
  'listing.updated': ListingUpdatedPayload;
  'notification.created': NotificationCreatedPayload;
  'notification.read': NotificationReadPayload;
  'conversation.cleared': ConversationClearedPayload;
};

export type UserEventDTO<T extends UserEventType = UserEventType> = {
  id: string;
  seq: string;
  type: T;
  payload: UserEventPayloadMap[T];
  createdAt: string;
};

export type AnyUserEventDTO = {
  [K in UserEventType]: UserEventDTO<K>;
}[UserEventType];

export type EventPageDTO = {
  items: AnyUserEventDTO[];
  lastSeq: string;
  reset: boolean;
};

export const userEventEnvelopeSchema = z.object({
  id: z.string().min(1),
  seq: eventCursorSchema,
  type: userEventTypeSchema,
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string().min(1),
});
