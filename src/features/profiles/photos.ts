import 'server-only';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { isModerator, assertModerator, type Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingImage, readStoredListingImage, storeListingImage } from '@/lib/storage';
import { prepareListingImage } from '@/features/listings/image-processing';
import { reviewImageSchema } from '@/features/admin/contracts';
import { writeAudit } from '@/lib/audit';

export async function uploadProfilePhoto(actor: Actor, file: Blob) {
  await enforceRateLimit(RATE_LIMITS.profileUpdate, actor.userId);
  const image = await prepareListingImage(file);
  const photoId = randomUUID();
  const key = `profiles/${photoId}.webp`;
  await storeListingImage(key, image.bytes, image.mimeType);
  try {
    const old = await db.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ photoStorageKey: string | null }[]>`SELECT "photoStorageKey" FROM "Profile" WHERE "userId"=${actor.userId} AND "universityId"=${actor.universityId} FOR UPDATE`;
      assert(rows.length === 1, 'PROFILE_REQUIRED', 'Önce profilini tamamla.', 403);
      await tx.profile.update({ where: { userId: actor.userId }, data: { photoId, photoStorageKey: key, photoMimeType: image.mimeType, photoSizeBytes: image.sizeBytes, photoStatus: 'PENDING' } });
      return rows[0].photoStorageKey;
    });
    if (old) await discardStoredListingImage(old);
    return { photoUrl: `/api/profiles/${actor.userId}/photo?v=${photoId}`, photoStatus: 'PENDING' as const };
  } catch (error) {
    // An ambiguous commit must never cause deletion of a registered object.
    const registered = await db.profile.findUnique({ where: { photoStorageKey: key }, select: { id: true } }).catch(() => undefined);
    if (registered === null) await discardStoredListingImage(key);
    throw error;
  }
}

export async function deleteProfilePhoto(actor: Actor) {
  await enforceRateLimit(RATE_LIMITS.profileUpdate, actor.userId);
  const old = await db.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ photoStorageKey: string | null }[]>`SELECT "photoStorageKey" FROM "Profile" WHERE "userId"=${actor.userId} AND "universityId"=${actor.universityId} FOR UPDATE`;
    assert(rows.length === 1, 'PROFILE_REQUIRED', 'Önce profilini tamamla.', 403);
    await tx.profile.update({ where: { userId: actor.userId }, data: { photoId: null, photoStorageKey: null, photoMimeType: null, photoSizeBytes: null, photoStatus: 'PENDING' } });
    return rows[0].photoStorageKey;
  });
  if (old) await discardStoredListingImage(old);
  return { success: true };
}

export async function getProfilePhoto(actor: Actor, userId: string, version: string | null) {
  const row = await db.profile.findFirst({ where: { userId, universityId: actor.universityId, emailVerifiedAt: { not: null } },
    select: { photoId: true, photoStatus: true, photoStorageKey: true, photoMimeType: true, photoSizeBytes: true, user: { select: { banned: true, bannedUntil: true } } } });
  const owner = userId === actor.userId;
  const staff = isModerator(actor);
  const banned = row?.user.banned && (!row.user.bannedUntil || row.user.bannedUntil > new Date());
  assert(row?.photoId && row.photoStorageKey && row.photoMimeType && row.photoSizeBytes
    && (!version || version === row.photoId) && (owner || staff || (row.photoStatus === 'APPROVED' && !banned)), 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
  return readStoredListingImage(row.photoStorageKey, { mimeType: row.photoMimeType, sizeBytes: row.photoSizeBytes });
}

export async function listPendingProfilePhotos(actor: Actor) {
  assertModerator(actor);
  const rows = await db.profile.findMany({ where: { universityId: actor.universityId, photoId: { not: null }, photoStatus: 'PENDING' },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: 50,
    select: { userId: true, displayName: true, photoId: true } });
  return rows.map(row => ({ id: row.photoId!, userId: row.userId, displayName: row.displayName, imageUrl: `/api/profiles/${row.userId}/photo?v=${row.photoId}` }));
}

export async function reviewProfilePhoto(actor: Actor, photoId: string, input: unknown) {
  assertModerator(actor);
  const { decision, reason } = reviewImageSchema.parse(input);
  assert(decision !== 'REJECT' || (reason && reason.length >= 5), 'REASON_REQUIRED', 'Reddetme gerekçesi en az 5 karakter olmalı.');
  return db.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string; photoStatus: string }[]>`SELECT "id", "photoStatus" FROM "Profile" WHERE "photoId"=${photoId} AND "universityId"=${actor.universityId} FOR UPDATE`;
    assert(rows.length === 1, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await tx.profile.update({ where: { id: rows[0].id }, data: { photoStatus: status } });
    if (rows[0].photoStatus !== status) await writeAudit(tx, { universityId: actor.universityId, actorId: actor.userId, action: decision === 'APPROVE' ? 'APPROVE_IMAGE' : 'REJECT_IMAGE', targetType: 'PROFILE_PHOTO', targetId: photoId, reason: reason ?? null });
    return { moderationStatus: status };
  });
}
