import { z } from 'zod';
import type { ListingStatus, OfferStatus, PriceMode } from '@/generated/prisma/client';

export const realtimeIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz kimlik.');

export const cursorTokenSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz sayfalama imleci.');

export const createConversationSchema = z.strictObject({
  listingId: realtimeIdSchema,
});

export const listConversationsSchema = z.strictObject({
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(50))
    .default(20),
  cursor: cursorTokenSchema.optional(),
});

export const listMessagesSchema = z.strictObject({
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(100))
    .default(50),
  before: cursorTokenSchema.optional(),
  cursor: cursorTokenSchema.optional(),
});

export const sendMessageSchema = z.strictObject({
  body: z
    .string()
    .trim()
    .min(1, 'Mesaj boş olamaz.')
    .max(2000, 'Mesaj en fazla 2000 karakter olabilir.'),
  clientMessageId: z.uuid('Geçersiz mesaj anahtarı.'),
});

export const markReadSchema = z.strictObject({
  lastMessageId: realtimeIdSchema,
});

export type CreateConversationInput = z.input<typeof createConversationSchema>;
export type ListConversationsInput = z.input<typeof listConversationsSchema>;
export type ListMessagesInput = z.input<typeof listMessagesSchema>;
export type SendMessageInput = z.input<typeof sendMessageSchema>;
export type MarkReadInput = z.input<typeof markReadSchema>;

export type MessageDTO = {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  body: string;
  createdAt: string;
};

export type ConversationOfferDTO = {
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

export type ConversationListingDTO = {
  id: string;
  title: string;
  priceKurus: number;
  priceMode: PriceMode;
  status: ListingStatus;
  sellerId: string;
  acceptedOfferId: string | null;
  imageUrl: string | null;
};

export type ConversationPartyDTO = {
  id: string;
  displayName: string;
  /** Animal avatar key (ADR-013); members have no profile photos. */
  avatar: string;
};

export type ConversationSummaryDTO = {
  id: string;
  updatedAt: string;
  listing: ConversationListingDTO;
  otherUser: ConversationPartyDTO;
  lastMessage: {
    id: string;
    senderId: string;
    body: string;
    createdAt: string;
  } | null;
  unreadCount: number;
};

export type ConversationPageDTO = {
  items: ConversationSummaryDTO[];
  nextCursor: string | null;
};

export type ConversationDetailDTO = {
  id: string;
  currentUserId: string;
  listing: ConversationListingDTO;
  otherUser: ConversationPartyDTO;
  isBlocked: boolean;
  blockedByMe: boolean;
  lastReadMessageId: string | null;
  messages: MessageDTO[];
  offers: ConversationOfferDTO[];
  nextCursor: string | null;
  latestEventSeq: string;
};

export type MessagePageDTO = {
  items: MessageDTO[];
  nextCursor: string | null;
};

export type ClearConversationResultDTO = {
  conversationId: string;
  clearedAt: string;
};

export type MarkReadResultDTO = {
  conversationId: string;
  lastReadMessageId: string;
};
