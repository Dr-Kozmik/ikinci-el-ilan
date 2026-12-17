import type { Metadata } from 'next';
import { LoginRequired } from '@/components/login-required';
import { notFound, redirect } from 'next/navigation';
import { PublicProfileView, type PublicProfileDTO } from '@/features/client/profile';
import { publicListingListWhere } from '@/features/listings/access';
import { marketplaceIdSchema } from '@/features/listings/contracts';
import { listingCardSelect, toListingCard } from '@/features/listings/dto';
import { notBannedUserWhere } from '@/features/auth/ban';
import { getVerifiedIdentity } from '@/lib/auth';
import { db } from '@/lib/db';
import { getOptionalActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Üye profili',
};

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const parsedId = marketplaceIdSchema.safeParse(rawId);
  if (!parsedId.success) {
    notFound();
  }
  const id = parsedId.data;

  const identity = await getVerifiedIdentity();
  if (!identity) {
    return <LoginRequired title="Üye profilini görmek için giriş yap" path={`/profil/${id}`} />;
  }

  const actor = await getOptionalActor();
  if (!actor) {
    redirect('/profil/olustur?next=' + encodeURIComponent(`/profil/${id}`));
  }

  const target = await db.profile.findFirst({
    where: {
      universityId: actor.universityId,
      emailVerifiedAt: { not: null },
      user: notBannedUserWhere(),
      OR: [{ userId: id }, { id }],
    },
    select: {
      userId: true,
      displayName: true,
      avatar: true,
      photoId: true,
      photoStatus: true,
      studentStatus: true,
      classYear: true,
      bio: true,
      createdAt: true,
      university: { select: { name: true } },
      department: { select: { name: true } },
    },
  });

  if (!target) {
    notFound();
  }

  const isSelf = target.userId === actor.userId;

  const [listingRows, completedSharesCount, blockRow] = await Promise.all([
    db.listing.findMany({
      where: {
        ...publicListingListWhere(actor.universityId),
        sellerId: target.userId,
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 24,
      select: listingCardSelect(actor),
    }),
    db.listing.count({
      where: {
        sellerId: target.userId,
        universityId: actor.universityId,
        moderationStatus: 'APPROVED',
        status: 'SOLD',
      },
    }),
    isSelf
      ? Promise.resolve(null)
      : db.block.findUnique({
          where: {
            blockerId_blockedId: {
              blockerId: actor.userId,
              blockedId: target.userId,
            },
          },
          select: { id: true },
        }),
  ]);

  const dto: PublicProfileDTO = {
    userId: target.userId,
    displayName: target.displayName,
    avatar: target.avatar,
    photoUrl: target.photoId && (isSelf || target.photoStatus === 'APPROVED') ? `/api/profiles/${target.userId}/photo?v=${target.photoId}` : null,
    universityName: target.university.name,
    departmentName: target.department?.name ?? null,
    studentStatus: target.studentStatus,
    classYear: target.classYear,
    bio: target.bio,
    createdAt: target.createdAt.toISOString(),
    completedSharesCount,
    isSelf,
    isBlocked: Boolean(blockRow),
    activeListings: listingRows.map(toListingCard),
  };

  return <PublicProfileView profile={dto} />;
}
