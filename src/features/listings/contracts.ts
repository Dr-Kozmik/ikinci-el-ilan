import { z } from 'zod';
import {
  LISTING_CATEGORIES,
  LISTING_FILE_KINDS,
  LISTING_MATERIAL_TYPES,
  type ListingCategorySlug,
  type ListingCategoryValue,
  type ListingFileKindValue,
  type ListingMaterialTypeValue,
} from './categories';

export type {
  ListingCategorySlug,
  ListingCategoryValue,
  ListingFileKindValue,
  ListingMaterialTypeValue,
};

export const marketplaceIdSchema = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const listingCategorySchema = z.enum(LISTING_CATEGORIES);
export const listingMaterialTypeSchema = z.enum(LISTING_MATERIAL_TYPES);
export const listingFileKindSchema = z.enum(LISTING_FILE_KINDS);
export const listingConditionSchema = z.enum(['LIKE_NEW', 'GOOD', 'FAIR']);
export const listingStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN']);
export const contentModerationStatusSchema = z.enum(['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED']);
export type ContentModerationStatusValue = z.infer<typeof contentModerationStatusSchema>;
export const listingImageRevisionStateSchema = z.enum(['LIVE', 'PROPOSED', 'PROPOSED_DELETE']);
export type ListingImageRevisionStateValue = z.infer<typeof listingImageRevisionStateSchema>;
export const ownListingTabSchema = z.enum([
  'drafts',
  'pending',
  'rejected',
  'live',
  'in_delivery',
  'done',
  'removed',
]);
export type OwnListingTab = z.infer<typeof ownListingTabSchema>;

/** Kampüs360 books carry no price (ADR-013): FREE = karşılıksız (giveaway), SWAP = takas (swap). */
export const priceModeSchema = z.enum(['FREE', 'SWAP']);
/** Kept for search cursors only; every listing has priceKurus 0 since ADR-013. */
export const priceKurusSchema = z.number().int().min(0).max(2_147_483_647);

export const updateListingSchema = z.strictObject({
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(3000).optional(),
  category: listingCategorySchema.optional(),
  materialType: listingMaterialTypeSchema.optional(),
  condition: listingConditionSchema.nullable().optional(),
  courseId: marketplaceIdSchema.nullable().optional(),
  rightsConfirmed: z.boolean().optional(),
  // Ignored on write (server always writes priceMode=FREE, priceKurus=0); still reject privileged fields via strictObject.
  priceMode: z.unknown().optional(),
  priceKurus: z.unknown().optional(),
});

export const createListingSchema = updateListingSchema;

export const submitListingSchema = z.strictObject({
  rightsConfirmed: z.boolean().optional(),
}).optional();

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
  tab: ownListingTabSchema.optional(),
});

export const maxListingImages = 6;
export const maxListingImageBytes = 8 * 1024 * 1024;
/** Single source for every "too large" answer (route body limit and image processing). */
export const listingImageTooLargeMessage = 'Fotoğraf en fazla 8 MB olabilir.';
/** Multipart framing allowance on top of the file itself for the request-body gate. */
export const listingImageRequestOverheadBytes = 256 * 1024;
export const listingImageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const maxListingFiles = 5;
export const maxListingFileBytes = 20 * 1024 * 1024;

export type CreateListingInput = z.input<typeof createListingSchema>;
export type UpdateListingInput = z.input<typeof updateListingSchema>;
export type SubmitListingInput = z.input<typeof submitListingSchema>;
export type ListingStateInput = z.input<typeof listingStateSchema>;
export type ListingDeliveryInput = z.input<typeof listingDeliverySchema>;
export type OwnListingsInput = z.input<typeof ownListingsSchema>;
export type PaginationInput = z.input<typeof paginationSchema>;

export type ListingCardDTO = {
  id: string;
  title: string;
  category: ListingCategoryValue;
  materialType: ListingMaterialTypeValue;
  priceMode: z.infer<typeof priceModeSchema>;
  status: z.infer<typeof listingStatusSchema>;
  condition: z.infer<typeof listingConditionSchema> | null;
  courseName?: string;
  departmentName?: string;
  imageUrl: string | null;
  fileKinds?: ListingFileKindValue[];
  sellerName?: string;
  isFavorite?: boolean;
  moderationStatus?: ContentModerationStatusValue;
  rejectionReason?: string | null;
  removalReason?: string | null;
  submittedAt?: string | null;
  publishedAt?: string | null;
  hasPendingEdit?: boolean;
  lastRejectedEditReason?: string | null;
};

export type ImageModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ListingImageDTO = {
  id: string;
  imageUrl: string;
  order: number;
  /** Only present for the owner and campus staff; everybody else only ever receives approved live photos. */
  moderationStatus?: ImageModerationStatus;
  /** Only present for the owner and campus staff. */
  revisionState?: ListingImageRevisionStateValue;
};

export type ListingFileDTO = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  fileKind: ListingFileKindValue;
  downloadUrl: string;
  /** Only present for the owner and campus staff. */
  revisionState?: ListingImageRevisionStateValue;
  createdAt: string;
};

/** Proposed edit awaiting moderator review while the live listing remains published (owner/staff only). */
export type PendingListingEditDTO = {
  submissionId: string;
  revision: number;
  submittedAt: string;
  title: string;
  description: string;
  category: ListingCategoryValue;
  materialType: ListingMaterialTypeValue;
  condition: z.infer<typeof listingConditionSchema> | null;
  priceMode: z.infer<typeof priceModeSchema>;
  courseId: string | null;
  proposedImages: ListingImageDTO[];
  deletedImageIds: string[];
  proposedFiles: ListingFileDTO[];
  deletedFileIds: string[];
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
  category: ListingCategoryValue;
  courseId: string | null;
  /** Member-only for profile link; omitted from GuestListingDetailDTO. */
  sellerId?: string;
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
  files: ListingFileDTO[];
  /** Owner and campus staff only; omitted from GuestListingDetailDTO. */
  rightsConfirmedAt?: string | null;
  pendingEdit?: PendingListingEditDTO | null;
  lastRejectedEditReason?: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Read-only detail for signed-out visitors (ADR-012): no owner/favorite/message/offer/moderation state, no seller ids. */
export type GuestListingDetailDTO = Omit<
  ListingDetailDTO,
  | 'sellerId'
  | 'rightsConfirmedAt'
  | 'isOwner'
  | 'canMessage'
  | 'hasAcceptedOffer'
  | 'isFavorite'
  | 'myRequest'
  | 'requests'
  | 'delivery'
  | 'moderationStatus'
  | 'rejectionReason'
  | 'removalReason'
  | 'submittedAt'
  | 'hasPendingEdit'
  | 'pendingEdit'
  | 'lastRejectedEditReason'
>;

export type ListingMetadataDTO = {
  departments: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; name: string; departmentId: string | null }[];
};

export type ListingPageDTO = { items: ListingCardDTO[]; nextCursor: string | null; totalCount?: number };
export type OwnListingCountsDTO = Record<OwnListingTab, number>;
export type OwnListingPageDTO = ListingPageDTO & { counts: OwnListingCountsDTO };
export type UnavailableFavoriteDTO = { id: string; unavailable: true };
export type FavoriteItemDTO = ListingCardDTO | UnavailableFavoriteDTO;
export type FavoritePageDTO = { items: FavoriteItemDTO[]; nextCursor: string | null };
