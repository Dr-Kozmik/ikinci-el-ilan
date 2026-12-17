import { z } from 'zod';
import type {
  ContentModerationStatus,
  ListingCategory,
  ListingMaterialType,
  ListingStatus,
  OfferStatus,
} from '@/generated/prisma/client';

export const offerIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz teklif kimliği.');

export const offerAmountKurusSchema = z
  .number()
  .int('Teklif tutarı tam kuruş olmalı.')
  .min(1, 'Teklif tutarı sıfırdan büyük olmalı.')
  .max(2_147_483_647, 'Teklif tutarı izin verilen sınırı aşıyor.');

export const clientOfferIdSchema = z.uuid('Geçersiz teklif anahtarı.');

/** An interest request ("talip ol", ADR-013): no amount; 0 is accepted for older clients. */
export const createOfferSchema = z.strictObject({
  amountKurus: z.literal(0).optional(),
  clientOfferId: clientOfferIdSchema,
  previousOfferId: offerIdSchema.optional(),
});

export const counterOfferSchema = z.strictObject({
  amountKurus: offerAmountKurusSchema,
  clientOfferId: clientOfferIdSchema,
});

export const offerActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('ACCEPT') }),
  z.strictObject({ action: z.literal('REJECT') }),
  z.strictObject({ action: z.literal('WITHDRAW') }),
  z.strictObject({ action: z.literal('CANCEL') }),
  z.strictObject({
    action: z.literal('COUNTER'),
    amountKurus: offerAmountKurusSchema,
    clientOfferId: clientOfferIdSchema,
  }),
]);

export const offerDirectionSchema = z.enum(['incoming', 'outgoing']);

export const listOwnOffersSchema = z.strictObject({
  direction: offerDirectionSchema.default('incoming'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(200).optional(),
});

export type CreateOfferInput = z.input<typeof createOfferSchema>;
export type CounterOfferInput = z.input<typeof counterOfferSchema>;
export type OfferActionInput = z.input<typeof offerActionSchema>;
export type OfferDirection = z.infer<typeof offerDirectionSchema>;
export type ListOwnOffersInput = z.input<typeof listOwnOffersSchema>;

export type OfferDTO = {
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

export type OwnOfferListingDTO = {
  id: string;
  title: string;
  status: ListingStatus;
  moderationStatus: ContentModerationStatus;
  category: ListingCategory;
  materialType: ListingMaterialType;
  isAvailable: boolean;
};

export type OwnOfferCounterpartyDTO = {
  userId: string;
  displayName: string;
  avatar: string;
  photoUrl: string | null;
};

export type OwnOfferItemDTO = {
  id: string;
  listingId: string;
  conversationId: string;
  status: OfferStatus;
  direction: OfferDirection;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  receivedAt: string | null;
  listing: OwnOfferListingDTO;
  counterparty: OwnOfferCounterpartyDTO;
  canAccept: boolean;
  canReject: boolean;
  canWithdraw: boolean;
  canCancel: boolean;
};

export type OwnOfferCountsDTO = {
  incoming: number;
  outgoing: number;
  incomingPending: number;
  outgoingPending: number;
};

export type OwnOffersPageDTO = {
  direction: OfferDirection;
  items: OwnOfferItemDTO[];
  nextCursor: string | null;
  counts: OwnOfferCountsDTO;
};
