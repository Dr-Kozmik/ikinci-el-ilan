import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import type { Actor } from '@/lib/permissions';
import type { GuestListingDetailDTO, ListingCardDTO, ListingDetailDTO, ListingImageDTO } from './contracts';

const cardFields = {
    id: true,
    title: true,
    priceKurus: true,
    status: true,
    condition: true,
    universityId: true,
    createdAt: true,
    course: { select: { name: true, department: { select: { name: true } } } },
    images: { orderBy: { order: 'asc' }, take: 1, select: { id: true } },
    seller: {
      select: { profile: { select: {
        universityId: true,
        displayName: true,
        department: { select: { name: true } },
      } } },
    },
} satisfies Prisma.ListingSelect;

export function listingCardSelect(actor: Actor) {
  return {
    ...cardFields,
    favorites: { where: { userId: actor.userId }, take: 1, select: { id: true } },
  } satisfies Prisma.ListingSelect;
}

/** Guest card: no favorites relation, no seller ids (only the profile display name and department). */
export function guestListingCardSelect() {
  return cardFields satisfies Prisma.ListingSelect;
}

/** Guest detail: no sellerId, no acceptedOfferId, no block relations. */
export function guestListingDetailSelect() {
  return {
    ...cardFields,
    category: true,
    courseId: true,
    description: true,
    priceMode: true,
    updatedAt: true,
    images: { orderBy: { order: 'asc' }, select: { id: true, order: true } },
  } satisfies Prisma.ListingSelect;
}

export function listingDetailSelect(actor: Actor) {
  const card = listingCardSelect(actor);
  return {
    ...card,
    sellerId: true,
    acceptedOfferId: true,
    category: true,
    courseId: true,
    description: true,
    priceMode: true,
    updatedAt: true,
    images: { orderBy: { order: 'asc' }, select: { id: true, order: true } },
    seller: { select: {
      ...card.seller.select,
      blocks: { where: { blockedId: actor.userId }, take: 1, select: { id: true } },
      blockedBy: { where: { blockerId: actor.userId }, take: 1, select: { id: true } },
    } },
  } satisfies Prisma.ListingSelect;
}

type GuestListingCardRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof guestListingCardSelect> }>;
type GuestListingDetailRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof guestListingDetailSelect> }>;
type ListingCardRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof listingCardSelect> }>;
type ListingDetailRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof listingDetailSelect> }>;

export function toListingImage(image: { id: string; order: number }): ListingImageDTO {
  return { id: image.id, imageUrl: `/api/images/${image.id}`, order: image.order };
}

export function toListingCard(listing: ListingCardRow): ListingCardDTO {
  return { ...toGuestListingCard(listing), isFavorite: listing.favorites.length > 0 };
}

/** Public card fields only; `isFavorite` is absent (not false) so a guest payload carries no viewer state. */
export function toGuestListingCard(listing: GuestListingCardRow): ListingCardDTO {
  const profile = listing.seller.profile;
  const seller = profile?.universityId === listing.universityId ? profile : undefined;
  const firstImage = listing.images[0];
  return {
    id: listing.id,
    title: listing.title,
    priceKurus: listing.priceKurus,
    status: listing.status,
    condition: listing.condition,
    courseName: listing.course?.name,
    departmentName: listing.course?.department?.name ?? seller?.department?.name,
    imageUrl: firstImage ? `/api/images/${firstImage.id}` : null,
    sellerName: seller?.displayName,
  };
}

export function toListingDetail(listing: ListingDetailRow, actor: Actor): ListingDetailDTO {
  const isOwner = listing.sellerId === actor.userId;
  return {
    ...toListingCard(listing),
    description: listing.description,
    category: listing.category,
    priceMode: listing.priceMode,
    courseId: listing.courseId,
    isOwner,
    canMessage: !isOwner && listing.status === 'ACTIVE'
      && !listing.seller.blocks.length && !listing.seller.blockedBy.length,
    hasAcceptedOffer: listing.acceptedOfferId !== null,
    images: listing.images.map(toListingImage),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}

export function toGuestListingDetail(listing: GuestListingDetailRow): GuestListingDetailDTO {
  return {
    ...toGuestListingCard(listing),
    description: listing.description,
    category: listing.category,
    priceMode: listing.priceMode,
    courseId: listing.courseId,
    images: listing.images.map(toListingImage),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}
