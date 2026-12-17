import { z } from 'zod';
import { parseCategoryParam, type ListingCategoryValue } from '@/features/listings/categories';
import {
  listingConditionSchema,
  listingFileKindSchema,
  listingMaterialTypeSchema,
  marketplaceIdSchema,
  paginationSchema,
} from '@/features/listings/contracts';

const categoryParamSchema = z
  .string()
  .trim()
  .transform((value, ctx): ListingCategoryValue => {
    const parsed = parseCategoryParam(value);
    if (!parsed) {
      ctx.addIssue({
        code: 'custom',
        message: 'Geçersiz kategori.',
      });
      return z.NEVER;
    }
    return parsed;
  });

export const listingSearchSortSchema = z.enum(['newest']);

export const searchListingsSchema = paginationSchema
  .extend({
    q: z.string().trim().max(120).optional(),
    category: categoryParamSchema.optional(),
    kategori: categoryParamSchema.optional(),
    department: marketplaceIdSchema.optional(),
    course: marketplaceIdSchema.optional(),
    materialType: listingMaterialTypeSchema.optional(),
    condition: listingConditionSchema.optional(),
    fileKind: listingFileKindSchema.optional(),
    sort: listingSearchSortSchema.default('newest'),
  })
  .transform(({ kategori, category, ...rest }) => ({
    ...rest,
    category: category ?? kategori,
  }));

export type ListingSearchInput = z.input<typeof searchListingsSchema>;
