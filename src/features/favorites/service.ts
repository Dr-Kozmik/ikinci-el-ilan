import 'server-only';
import { db, lockListing } from '@/lib/db';
import type { Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { assertListingFound } from '@/features/listings/access';
import {
  marketplaceIdSchema,
  paginationSchema,
  type FavoriteItemDTO,
  type FavoritePageDTO,
  type PaginationInput,
} from '@/features/listings/contracts';
import { listingCardSelect, toListingCard } from '@/features/listings/dto';
import { decodeListingCursor, encodeListingCursor } from '@/features/listings/pagination';
import { setFavoriteSchema } from './contracts';

export async function setFavorite(actor: Actor, listingId: string, favorite: boolean): Promise<{ isFavorite: boolean }> {
  const id = marketplaceIdSchema.parse(listingId);
  const { favorite: shouldSave } = setFavoriteSchema.parse({ favorite });
  await enforceRateLimit(RATE_LIMITS.favorite, actor.userId);
  if (!shouldSave) {
    await db.favorite.deleteMany({ where: { userId: actor.userId, listingId: id } });
    return { isFavorite: false };
  }

  const where = {
    id,
    universityId: actor.universityId,
    moderationStatus: 'APPROVED',
    status: 'ACTIVE',
  } as const;
  const select = { id: true };
  await db.$transaction(async (tx) => {
    assertListingFound(await tx.listing.findFirst({ where, select }));
    assertListingFound(await lockListing(tx, id));
    assertListingFound(await tx.listing.findFirst({ where, select }));
    await tx.favorite.createMany({ data: { userId: actor.userId, listingId: id }, skipDuplicates: true });
  });
  return { isFavorite: true };
}

export async function listFavorites(actor: Actor, input: PaginationInput = {}): Promise<FavoritePageDTO> {
  const { limit, cursor } = paginationSchema.parse(input);
  const boundary = decodeListingCursor(cursor, 'favorites');
  const rows = await db.favorite.findMany({
    where: {
      userId: actor.userId,
      listing: {
        universityId: actor.universityId,
      },
      OR: boundary ? [
        { createdAt: { lt: boundary.createdAt } },
        { createdAt: boundary.createdAt, id: { lt: boundary.id } },
      ] : undefined,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      id: true,
      createdAt: true,
      listing: {
        select: {
          ...listingCardSelect(actor),
          sellerId: true,
          moderationStatus: true,
        },
      },
    },
  });

  const page = rows.slice(0, limit);
  const items: FavoriteItemDTO[] = page.map(({ listing }) => {
    const isPublic =
      listing.moderationStatus === 'APPROVED' &&
      (listing.status === 'ACTIVE' || listing.status === 'RESERVED' || listing.status === 'SOLD');
    if (isPublic || listing.sellerId === actor.userId) {
      return toListingCard(listing);
    }
    return { id: listing.id, unavailable: true as const };
  });

  return {
    items,
    nextCursor: rows.length > limit ? encodeListingCursor('favorites', page[page.length - 1]) : null,
  };
}
