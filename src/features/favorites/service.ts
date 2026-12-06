import 'server-only';
import { db, lockListing } from '@/lib/db';
import type { Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { assertListingFound, listingVisibleTo } from '@/features/listings/access';
import {
  marketplaceIdSchema,
  paginationSchema,
  type ListingPageDTO,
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

  const where = { id, universityId: actor.universityId, status: 'ACTIVE' } as const;
  const select = { id: true };
  await db.$transaction(async (tx) => {
    assertListingFound(await tx.listing.findFirst({ where, select }));
    assertListingFound(await lockListing(tx, id));
    assertListingFound(await tx.listing.findFirst({ where, select }));
    await tx.favorite.createMany({ data: { userId: actor.userId, listingId: id }, skipDuplicates: true });
  });
  return { isFavorite: true };
}

export async function listFavorites(actor: Actor, input: PaginationInput = {}): Promise<ListingPageDTO> {
  const { limit, cursor } = paginationSchema.parse(input);
  const boundary = decodeListingCursor(cursor, 'favorites');
  const rows = await db.favorite.findMany({
    where: {
      userId: actor.userId,
      listing: {
        ...listingVisibleTo(actor),
        status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
      },
      OR: boundary ? [
        { createdAt: { lt: boundary.createdAt } },
        { createdAt: boundary.createdAt, id: { lt: boundary.id } },
      ] : undefined,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: { id: true, createdAt: true, listing: { select: listingCardSelect(actor) } },
  });

  const page = rows.slice(0, limit);
  return {
    items: page.map(({ listing }) => toListingCard(listing)),
    nextCursor: rows.length > limit ? encodeListingCursor('favorites', page[page.length - 1]) : null,
  };
}
