import { z } from 'zod';
import {
  listingCategorySchema,
  listingConditionSchema,
  marketplaceIdSchema,
  paginationSchema,
  priceKurusSchema,
  priceModeSchema,
} from '@/features/listings/contracts';

const queryPriceSchema = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(priceKurusSchema);

export const listingSearchSortSchema = z.enum(['newest', 'price-asc', 'price-desc']);

export const searchListingsSchema = paginationSchema.extend({
  q: z.string().trim().max(120).optional(),
  category: listingCategorySchema.optional(),
  department: marketplaceIdSchema.optional(),
  course: marketplaceIdSchema.optional(),
  condition: listingConditionSchema.optional(),
  /** FREE (karşılıksız) or SWAP (takas), ADR-013. */
  mode: priceModeSchema.optional(),
  min: queryPriceSchema.optional(),
  max: queryPriceSchema.optional(),
  sort: listingSearchSortSchema.default('newest'),
}).refine(({ min, max }) => min === undefined || max === undefined || min <= max, {
  path: ['max'],
  message: 'En yüksek fiyat, en düşük fiyattan az olamaz.',
});

export type ListingSearchInput = z.input<typeof searchListingsSchema>;
