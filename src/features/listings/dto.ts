import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { parseListingSnapshot } from '@/features/moderation/snapshots';
import { isModerator, type Actor } from '@/lib/permissions';
import type {
  GuestListingDetailDTO,
  ImageModerationStatus,
  ListingCardDTO,
  ListingDeliveryDTO,
  ListingDetailDTO,
  ListingFileDTO,
  ListingFileKindValue,
  ListingImageDTO,
  ListingImageRevisionStateValue,
  ListingRequestDTO,
  PendingListingEditDTO,
} from './contracts';

/**
 * Photos anybody may see: approved by a moderator and currently live on the published listing.
 * PROPOSED photos are never exposed to the public; PROPOSED_DELETE photos stay live until EDIT approval.
 */
export const approvedImageWhere = {
  moderationStatus: 'APPROVED',
  revisionState: { in: ['LIVE', 'PROPOSED_DELETE'] },
} satisfies Prisma.ListingImageWhereInput;

/**
 * Digital files currently live on a published listing.
 * PROPOSED files are never exposed to non-owner non-staff viewers; PROPOSED_DELETE stays live until EDIT approval.
 */
export const liveFileWhere = {
  revisionState: { in: ['LIVE', 'PROPOSED_DELETE'] },
} satisfies Prisma.ListingFileWhereInput;

const cardFields = {
  id: true,
  title: true,
  category: true,
  materialType: true,
  priceMode: true,
  status: true,
  condition: true,
  universityId: true,
  createdAt: true,
  publishedAt: true,
  course: { select: { name: true, department: { select: { name: true } } } },
  images: { where: approvedImageWhere, orderBy: { order: 'asc' }, take: 1, select: { id: true } },
  files: {
    where: liveFileWhere,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { fileKind: true },
  },
  seller: {
    select: {
      profile: {
        select: {
          universityId: true,
          displayName: true,
          avatar: true,
          department: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.ListingSelect;

export function listingCardSelect(actor: Actor) {
  return {
    ...cardFields,
    favorites: { where: { userId: actor.userId }, take: 1, select: { id: true } },
  } satisfies Prisma.ListingSelect;
}

export function ownListingCardSelect(actor: Actor) {
  return {
    ...listingCardSelect(actor),
    moderationStatus: true,
    rejectionReason: true,
    removalReason: true,
    submittedAt: true,
    publishedAt: true,
    images: {
      where: { revisionState: { in: ['LIVE', 'PROPOSED_DELETE'] as ('LIVE' | 'PROPOSED_DELETE')[] } },
      orderBy: { order: 'asc' as const },
      take: 1,
      select: { id: true },
    },
    files: {
      where: liveFileWhere,
      orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
      select: { fileKind: true },
    },
    submissions: {
      where: {
        kind: 'EDIT' as const,
        decision: { in: ['PENDING', 'REJECTED', 'APPROVED'] as ('PENDING' | 'REJECTED' | 'APPROVED')[] },
      },
      orderBy: [{ revision: 'desc' as const }],
      take: 3,
      select: { id: true, decision: true, reason: true },
    },
  } satisfies Prisma.ListingSelect;
}

/** Guest card: no favorites relation, no seller ids, no moderation metadata. */
export function guestListingCardSelect() {
  return cardFields satisfies Prisma.ListingSelect;
}

/** Guest detail: no sellerId, no rightsConfirmedAt, no acceptedOfferId, no block relations, no moderation metadata. */
export function guestListingDetailSelect() {
  return {
    ...cardFields,
    courseId: true,
    description: true,
    updatedAt: true,
    images: { where: approvedImageWhere, orderBy: { order: 'asc' }, select: { id: true, order: true } },
    files: {
      where: liveFileWhere,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        fileKind: true,
        createdAt: true,
      },
    },
  } satisfies Prisma.ListingSelect;
}

const partyProfile = { select: { profile: { select: { displayName: true, avatar: true } } } } as const;

export function listingDetailSelect(actor: Actor) {
  const card = listingCardSelect(actor);
  const staff = isModerator(actor);
  return {
    ...card,
    sellerId: true,
    acceptedOfferId: true,
    courseId: true,
    description: true,
    rightsConfirmedAt: true,
    moderationStatus: true,
    submittedAt: true,
    rejectionReason: true,
    removalReason: true,
    updatedAt: true,
    // Owner and campus staff see every photo with its review/revision state; everybody else only approved live ones.
    images: {
      where: staff ? undefined : { OR: [approvedImageWhere, { listing: { sellerId: actor.userId } }] },
      orderBy: { order: 'asc' },
      select: { id: true, order: true, moderationStatus: true, revisionState: true },
    },
    // Owner and campus staff see every file with its revision state; everybody else only live files.
    files: {
      where: staff ? undefined : { OR: [liveFileWhere, { listing: { sellerId: actor.userId } }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        fileKind: true,
        revisionState: true,
        createdAt: true,
      },
    },
    // Pending EDIT revision and most recent decided EDIT (for lastRejectedEditReason), owner and staff only.
    submissions: {
      where: {
        kind: 'EDIT' as const,
        decision: { in: ['PENDING', 'REJECTED', 'APPROVED'] as ('PENDING' | 'REJECTED' | 'APPROVED')[] },
        ...(staff ? {} : { listing: { sellerId: actor.userId } }),
      },
      orderBy: [{ revision: 'desc' as const }],
      take: 3,
      select: {
        id: true,
        revision: true,
        decision: true,
        snapshot: true,
        reason: true,
        submittedAt: true,
      },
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
    seller: {
      select: {
        ...card.seller.select,
        blocks: { where: { blockedId: actor.userId }, take: 1, select: { id: true } },
        blockedBy: { where: { blockerId: actor.userId }, take: 1, select: { id: true } },
      },
    },
  } satisfies Prisma.ListingSelect;
}

type GuestListingCardRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof guestListingCardSelect> }>;
type GuestListingDetailRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof guestListingDetailSelect> }>;
type ListingCardRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof listingCardSelect> }>;
type OwnListingCardRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof ownListingCardSelect> }>;
type ListingDetailRow = Prisma.ListingGetPayload<{ select: ReturnType<typeof listingDetailSelect> }>;

export function toListingImage(image: {
  id: string;
  order: number;
  moderationStatus?: ImageModerationStatus;
  revisionState?: ListingImageRevisionStateValue;
}): ListingImageDTO {
  return {
    id: image.id,
    imageUrl: `/api/images/${image.id}`,
    order: image.order,
    ...(image.moderationStatus ? { moderationStatus: image.moderationStatus } : {}),
    ...(image.revisionState ? { revisionState: image.revisionState } : {}),
  };
}

export function toListingFile(
  listingId: string,
  file: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    fileKind: ListingFileKindValue;
    createdAt: Date;
    revisionState?: ListingImageRevisionStateValue;
  },
  includeRevisionState = false,
): ListingFileDTO {
  return {
    id: file.id,
    originalName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    fileKind: file.fileKind,
    downloadUrl: `/api/listings/${listingId}/files/${file.id}`,
    ...(includeRevisionState && file.revisionState ? { revisionState: file.revisionState } : {}),
    createdAt: file.createdAt.toISOString(),
  };
}

export function toListingCard(listing: ListingCardRow): ListingCardDTO {
  return { ...toGuestListingCard(listing), isFavorite: listing.favorites.length > 0 };
}

export function toOwnListingCard(listing: OwnListingCardRow): ListingCardDTO {
  const hasPendingEdit = listing.submissions.some((sub) => sub.decision === 'PENDING');
  const latestDecidedEdit = listing.submissions.find(
    (sub) => sub.decision === 'REJECTED' || sub.decision === 'APPROVED',
  );
  const lastRejectedEditReason =
    latestDecidedEdit?.decision === 'REJECTED' ? latestDecidedEdit.reason : null;

  return {
    ...toListingCard(listing),
    moderationStatus: listing.moderationStatus,
    rejectionReason: listing.rejectionReason,
    removalReason: listing.removalReason,
    submittedAt: listing.submittedAt?.toISOString() ?? null,
    publishedAt: listing.publishedAt?.toISOString() ?? null,
    hasPendingEdit,
    lastRejectedEditReason,
  };
}

/** Public card fields only; `isFavorite` and moderation fields are absent so a guest payload stays clean. */
export function toGuestListingCard(listing: GuestListingCardRow): ListingCardDTO {
  const profile = listing.seller.profile;
  const seller = profile?.universityId === listing.universityId ? profile : undefined;
  const firstImage = listing.images[0];
  const fileKinds =
    listing.files.length > 0 ? [...new Set(listing.files.map((file) => file.fileKind))] : undefined;
  return {
    id: listing.id,
    title: listing.title,
    category: listing.category,
    materialType: listing.materialType,
    priceMode: listing.priceMode === 'SWAP' ? 'SWAP' : 'FREE',
    status: listing.status,
    condition: listing.condition,
    courseName: listing.course?.name,
    departmentName: listing.course?.department?.name ?? seller?.department?.name,
    imageUrl: firstImage ? `/api/images/${firstImage.id}` : null,
    ...(fileKinds ? { fileKinds } : {}),
    sellerName: seller?.displayName,
    publishedAt: listing.publishedAt?.toISOString() ?? null,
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

function buildPendingEdit(listing: ListingDetailRow): PendingListingEditDTO | null {
  const pending = listing.submissions.find((sub) => sub.decision === 'PENDING');
  if (!pending) return null;
  const snapshot = parseListingSnapshot(pending.snapshot);
  if (!snapshot) return null;
  const proposedImages = listing.images
    .filter((img) => img.revisionState === 'PROPOSED')
    .map(toListingImage);
  const deletedImageIds =
    snapshot.deletedImageIds ??
    listing.images.filter((img) => img.revisionState === 'PROPOSED_DELETE').map((img) => img.id);
  const proposedFiles = listing.files
    .filter((file) => file.revisionState === 'PROPOSED')
    .map((file) => toListingFile(listing.id, file, true));
  const deletedFileIds =
    snapshot.deletedFileIds ??
    listing.files.filter((file) => file.revisionState === 'PROPOSED_DELETE').map((file) => file.id);

  return {
    submissionId: pending.id,
    revision: pending.revision,
    submittedAt: pending.submittedAt.toISOString(),
    title: snapshot.title,
    description: snapshot.description,
    category: snapshot.category,
    materialType: snapshot.materialType,
    condition: snapshot.condition,
    priceMode: snapshot.priceMode === 'SWAP' ? 'SWAP' : 'FREE',
    courseId: snapshot.courseId,
    proposedImages,
    deletedImageIds,
    proposedFiles,
    deletedFileIds,
  };
}

export function toListingDetail(listing: ListingDetailRow, actor: Actor): ListingDetailDTO {
  const isOwner = listing.sellerId === actor.userId;
  const canSeeModeration = isOwner || isModerator(actor);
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

  const pendingEdit = canSeeModeration ? buildPendingEdit(listing) : undefined;
  const latestDecidedEdit = canSeeModeration
    ? listing.submissions.find((sub) => sub.decision === 'REJECTED' || sub.decision === 'APPROVED')
    : undefined;
  const lastRejectedEditReason = canSeeModeration
    ? (latestDecidedEdit?.decision === 'REJECTED' ? latestDecidedEdit.reason : null)
    : undefined;

  return {
    ...toListingCard(listing),
    moderationStatus: listing.moderationStatus,
    publishedAt: listing.publishedAt?.toISOString() ?? null,
    ...(canSeeModeration
      ? {
          submittedAt: listing.submittedAt?.toISOString() ?? null,
          rejectionReason: listing.rejectionReason,
          removalReason: listing.removalReason,
          rightsConfirmedAt: listing.rightsConfirmedAt?.toISOString() ?? null,
          hasPendingEdit: Boolean(pendingEdit),
          pendingEdit,
          lastRejectedEditReason,
        }
      : {}),
    description: listing.description,
    category: listing.category,
    courseId: listing.courseId,
    sellerId: listing.sellerId,
    sellerAvatar: listing.seller.profile?.avatar,
    isOwner,
    myRequest: own ? { offerId: own.id, conversationId: own.conversationId, status: own.status } : null,
    requests,
    delivery: toDelivery(listing, actor),
    canMessage:
      !isOwner &&
      listing.status === 'ACTIVE' &&
      listing.moderationStatus === 'APPROVED' &&
      !listing.seller.blocks.length &&
      !listing.seller.blockedBy.length,
    hasAcceptedOffer: listing.acceptedOfferId !== null,
    images: listing.images.map((img) =>
      canSeeModeration ? toListingImage(img) : toListingImage({ id: img.id, order: img.order }),
    ),
    files: listing.files.map((file) => toListingFile(listing.id, file, canSeeModeration)),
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
    publishedAt: listing.publishedAt?.toISOString() ?? null,
    images: listing.images.map(toListingImage),
    files: listing.files.map((file) => toListingFile(listing.id, file, false)),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}
