import { z } from 'zod';
import type { OfferStatus } from '@/generated/prisma/client';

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

export type CreateOfferInput = z.input<typeof createOfferSchema>;
export type CounterOfferInput = z.input<typeof counterOfferSchema>;
export type OfferActionInput = z.input<typeof offerActionSchema>;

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
