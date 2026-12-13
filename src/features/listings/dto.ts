import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import type { Actor } from '@/lib/permissions';
import type {
  GuestListingDetailDTO,
  ImageModerationStatus,
  ListingCardDTO,
  ListingDeliveryDTO,
  ListingDetailDTO,
  ListingImageDTO,
  ListingRequestDTO,
} from './contracts';

/** Photos anybody may see: approved by a moderator (ADR-013). */
export const approvedImageWhere = { moderationStatus: 'APPROVED' } satisfies Prisma.ListingImageWhereInput;

const cardFields = {
    id: true,
    title: true,
    priceMode: true,
    status: true,
    condition: true,
    universityId: true,
    createdAt: true,
    course: { select: { name: true, department: { select: { name: true } } } },
    images: { where: approvedImageWhere, orderBy: { order: 'asc' }, take: 1, select: { id: true } },
    seller: {
      select: { profile: { select: {
        universityId: true,
        displayName: true,
        avatar: true,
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
    updatedAt: true,
    images: { where: approvedImageWhere, orderBy: { order: 'asc' }, select: { id: true, order: true } },
  } satisfies Prisma.ListingSelect;
}

const partyProfile = { select: { profile: { select: { displayName: true, avatar: true } } } } as const;

export function listingDetailSelect(actor: Actor) {
  const card = listingCardSelect(actor);
  return {
    ...card,
    sellerId: true,
    acceptedOfferId: true,
    category: true,
    courseId: true,
    description: true,
    updatedAt: true,
    // The owner sees every photo with its review state; everybody else only approved ones.
    images: {
      where: { OR: [approvedImageWhere, { listing: { sellerId: actor.userId } }] },
      orderBy: { order: 'asc' },
      select: { id: true, order: true, moderationStatus: true },
    },
    // Interest requests: the owner receives them, a member sees only their own.
    offers: {
      where: {
        status: { in: ['PENDING', 'ACCEPTED'] },
        OR: [{ recipientId: actor.userId }, { proposerId: actor.userId }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        conversationId: true,
        proposerId: true,
        recipientId: true,
        status: true,
        createdAt: true,
        proposer: partyProfile,
      },
    },
    acceptedOffer: {
      select: {
        id: true,
        conversationId: true,
        proposerId: true,
        recipientId: true,
        deliveredAt: true,
        receivedAt: true,
        proposer: partyProfile,
        recipient: partyProfile,
      },
    },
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

export function toListingImage(image: { id: string; order: number; moderationStatus?: ImageModerationStatus }): ListingImageDTO {
  return {
    id: image.id,
    imageUrl: `/api/images/${image.id}`,
    order: image.order,
    ...(image.moderationStatus ? { moderationStatus: image.moderationStatus } : {}),
  };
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
    priceMode: listing.priceMode === 'SWAP' ? 'SWAP' : 'FREE',
    status: listing.status,
    condition: listing.condition,
    courseName: listing.course?.name,
    departmentName: listing.course?.department?.name ?? seller?.department?.name,
    imageUrl: firstImage ? `/api/images/${firstImage.id}` : null,
    sellerName: seller?.displayName,
  };
}

const MEMBER = 'Kampüs üyesi';

function toDelivery(listing: ListingDetailRow, actor: Actor): ListingDeliveryDTO | null {
  const agreement = listing.acceptedOffer;
  if (!agreement) return null;
  const giverIsProposer = agreement.proposerId === listing.sellerId;
  const receiverId = giverIsProposer ? agreement.recipientId : agreement.proposerId;
  const role = actor.userId === listing.sellerId ? 'GIVER' : actor.userId === receiverId ? 'RECEIVER' : null;
  if (!role) return null;
  const receiver = (giverIsProposer ? agreement.recipient : agreement.proposer).profile;
  const giver = (giverIsProposer ? agreement.proposer : agreement.recipient).profile;
  return {
    role,
    conversationId: agreement.conversationId,
    otherName: (role === 'GIVER' ? receiver : giver)?.displayName ?? MEMBER,
    deliveredAt: agreement.deliveredAt?.toISOString() ?? null,
    receivedAt: agreement.receivedAt?.toISOString() ?? null,
  };
}

export function toListingDetail(listing: ListingDetailRow, actor: Actor): ListingDetailDTO {
  const isOwner = listing.sellerId === actor.userId;
  const own = listing.offers.find((offer) => !isOwner && offer.proposerId === actor.userId);
  const requests: ListingRequestDTO[] = isOwner
    ? listing.offers
        .filter((offer) => offer.recipientId === actor.userId && offer.proposerId !== listing.sellerId)
        .map((offer) => ({
          offerId: offer.id,
          conversationId: offer.conversationId,
          requesterName: offer.proposer.profile?.displayName ?? MEMBER,
          requesterAvatar: offer.proposer.profile?.avatar ?? 'CAT',
          status: offer.status,
          createdAt: offer.createdAt.toISOString(),
        }))
    : [];
  return {
    ...toListingCard(listing),
    description: listing.description,
    category: listing.category,
    courseId: listing.courseId,
    sellerAvatar: listing.seller.profile?.avatar,
    isOwner,
    myRequest: own ? { offerId: own.id, conversationId: own.conversationId, status: own.status } : null,
    requests,
    delivery: toDelivery(listing, actor),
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
    courseId: listing.courseId,
    sellerAvatar: listing.seller.profile?.avatar,
    images: listing.images.map(toListingImage),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}
