import { z } from 'zod';

export const marketplaceIdSchema = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const listingCategorySchema = z.enum(['BOOK']);
export const listingConditionSchema = z.enum(['LIKE_NEW', 'GOOD', 'FAIR']);
export const listingStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN']);
export const priceModeSchema = z.enum(['FIXED', 'NEGOTIABLE', 'FREE']);
export const priceKurusSchema = z.number().int().min(0).max(2_147_483_647);

export const updateListingSchema = z.strictObject({
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(3000).optional(),
  category: listingCategorySchema.optional(),
  condition: listingConditionSchema.optional(),
  priceMode: priceModeSchema.optional(),
  priceKurus: priceKurusSchema.optional(),
  courseId: marketplaceIdSchema.nullable().optional(),
});

export const createListingSchema = updateListingSchema;

export const listingStateSchema = z.strictObject({
  action: z.enum(['RESERVE', 'SOLD', 'REOPEN', 'ARCHIVE']),
});

export const paginationSchema = z.strictObject({
  limit: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(50))
    .default(20),
  cursor: z.string().min(1).max(512).regex(/^[a-zA-Z0-9_-]+$/).optional(),
});

export const ownListingsSchema = paginationSchema.extend({
  status: listingStatusSchema.optional(),
});

export const maxListingImages = 6;
export const maxListingImageBytes = 8 * 1024 * 1024;
/** Single source for every "too large" answer (route body limit and image processing). */
export const listingImageTooLargeMessage = 'Fotoğraf en fazla 8 MB olabilir.';
/** Multipart framing allowance on top of the file itself for the request-body gate. */
export const listingImageRequestOverheadBytes = 256 * 1024;
export const listingImageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type CreateListingInput = z.input<typeof createListingSchema>;
export type UpdateListingInput = z.input<typeof updateListingSchema>;
export type ListingStateInput = z.input<typeof listingStateSchema>;
export type OwnListingsInput = z.input<typeof ownListingsSchema>;
export type PaginationInput = z.input<typeof paginationSchema>;

export type ListingCardDTO = {
  id: string;
  title: string;
  priceKurus: number;
  status: z.infer<typeof listingStatusSchema>;
  condition: z.infer<typeof listingConditionSchema>;
  courseName?: string;
  departmentName?: string;
  imageUrl: string | null;
  sellerName?: string;
  isFavorite?: boolean;
};

export type ListingImageDTO = {
  id: string;
  imageUrl: string;
  order: number;
};

export type ListingDetailDTO = ListingCardDTO & {
  description: string;
  category: z.infer<typeof listingCategorySchema>;
  priceMode: z.infer<typeof priceModeSchema>;
  courseId: string | null;
  isOwner: boolean;
  canMessage: boolean;
  hasAcceptedOffer: boolean;
  images: ListingImageDTO[];
  createdAt: string;
  updatedAt: string;
};

/** Read-only detail for signed-out visitors (ADR-012): no owner/favorite/message/offer state, no seller ids. */
export type GuestListingDetailDTO = Omit<ListingDetailDTO, 'isOwner' | 'canMessage' | 'hasAcceptedOffer' | 'isFavorite'>;

export type ListingMetadataDTO = {
  departments: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; name: string; departmentId: string | null }[];
};

export type ListingPageDTO = { items: ListingCardDTO[]; nextCursor: string | null };
