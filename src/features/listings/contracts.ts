import { z } from 'zod';

export const marketplaceIdSchema = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const listingCategorySchema = z.enum(['BOOK']);
export const listingConditionSchema = z.enum(['LIKE_NEW', 'GOOD', 'FAIR']);
export const listingStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN']);
/** Kampüs360 books carry no price (ADR-013): FREE = karşılıksız (giveaway), SWAP = takas (swap). */
export const priceModeSchema = z.enum(['FREE', 'SWAP']);
/** Kept for search cursors only; every listing has priceKurus 0 since ADR-013. */
export const priceKurusSchema = z.number().int().min(0).max(2_147_483_647);

export const updateListingSchema = z.strictObject({
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(3000).optional(),
  category: listingCategorySchema.optional(),
  condition: listingConditionSchema.optional(),
  priceMode: priceModeSchema.optional(),
  courseId: marketplaceIdSchema.nullable().optional(),
});

export const createListingSchema = updateListingSchema;

export const listingStateSchema = z.strictObject({
  action: z.enum(['RESERVE', 'SOLD', 'REOPEN', 'ARCHIVE']),
});

/** Two-sided handover (ADR-013): the giver sends DELIVERED, the receiver sends RECEIVED. */
export const listingDeliverySchema = z.strictObject({
  action: z.enum(['DELIVERED', 'RECEIVED']),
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
export type ListingDeliveryInput = z.input<typeof listingDeliverySchema>;
export type OwnListingsInput = z.input<typeof ownListingsSchema>;
export type PaginationInput = z.input<typeof paginationSchema>;

export type ListingCardDTO = {
  id: string;
  title: string;
  priceMode: z.infer<typeof priceModeSchema>;
  status: z.infer<typeof listingStatusSchema>;
  condition: z.infer<typeof listingConditionSchema>;
  courseName?: string;
  departmentName?: string;
  imageUrl: string | null;
  sellerName?: string;
  isFavorite?: boolean;
};

export type ImageModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ListingImageDTO = {
  id: string;
  imageUrl: string;
  order: number;
  /** Only present for the owner; everybody else only ever receives approved photos. */
  moderationStatus?: ImageModerationStatus;
};

/** A member who marked interest ("talip oldu"); shown to the listing owner only. */
export type ListingRequestDTO = {
  offerId: string;
  conversationId: string;
  requesterName: string;
  requesterAvatar: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED' | 'CANCELED';
  createdAt: string;
};

/** Handover state for the two parties of the accepted request. */
export type ListingDeliveryDTO = {
  role: 'GIVER' | 'RECEIVER';
  conversationId: string;
  otherName: string;
  deliveredAt: string | null;
  receivedAt: string | null;
};

export type ListingDetailDTO = ListingCardDTO & {
  description: string;
  category: z.infer<typeof listingCategorySchema>;
  courseId: string | null;
  sellerAvatar?: string;
  isOwner: boolean;
  canMessage: boolean;
  hasAcceptedOffer: boolean;
  /** The viewer's own open/accepted request on this listing, if any (non-owners). */
  myRequest: { offerId: string; conversationId: string; status: ListingRequestDTO['status'] } | null;
  /** Interested members, owner only (empty for everybody else). */
  requests: ListingRequestDTO[];
  delivery: ListingDeliveryDTO | null;
  images: ListingImageDTO[];
  createdAt: string;
  updatedAt: string;
};

/** Read-only detail for signed-out visitors (ADR-012): no owner/favorite/message/offer state, no seller ids. */
export type GuestListingDetailDTO = Omit<ListingDetailDTO, 'isOwner' | 'canMessage' | 'hasAcceptedOffer' | 'isFavorite' | 'myRequest' | 'requests' | 'delivery'>;

export type ListingMetadataDTO = {
  departments: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; name: string; departmentId: string | null }[];
};

export type ListingPageDTO = { items: ListingCardDTO[]; nextCursor: string | null };
