import 'server-only';
import { randomUUID } from 'node:crypto';
import { isSignificantListingEdit } from '@/features/moderation/significance';
import { parseListingSnapshot } from '@/features/moderation/snapshots';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { isModerator, type Actor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { discardStoredListingFile, readStoredListingFile, storeListingFile } from '@/lib/storage';
import {
  assertListingEditable,
  assertListingFound,
  assertNoOpenOffers,
  lockOwnedListing,
  ownedListingWhere,
  publicListingDetailWhere,
} from './access';
import { marketplaceIdSchema, maxListingFiles, type ListingFileDTO } from './contracts';
import { liveFileWhere, toListingFile } from './dto';
import { validateListingFileBytes } from './file-validation';
import { prepareListingImage } from './image-processing';
import { createUpdatedEditSubmission, createUpdatedInitialSubmission } from './images';
import { notifyListingEditSubmitted } from './service';

export async function uploadListingFile(
  actor: Actor,
  listingId: string,
  file: Blob,
  fileName?: string,
): Promise<ListingFileDTO> {
  const id = marketplaceIdSchema.parse(listingId);
  await enforceRateLimit(RATE_LIMITS.listingFileUpload, actor.userId);

  const listing = await db.listing.findFirst({
    where: ownedListingWhere(actor, id),
    select: {
      status: true,
      moderationStatus: true,
      materialType: true,
      _count: {
        select: {
          files: { where: { revisionState: { in: ['LIVE', 'PROPOSED'] } } },
        },
      },
    },
  });
  assertListingFound(listing);
  assertListingEditable(listing.status, listing.moderationStatus);
  assert(
    listing.materialType === 'DIGITAL',
    'LISTING_NOT_DIGITAL',
    'Dosya yalnızca dijital ilanlara yüklenebilir.',
    409,
  );
  assert(
    listing._count.files < maxListingFiles,
    'FILE_LIMIT',
    'İlana en fazla 5 dosya eklenebilir.',
    409,
  );
  if (listing.status === 'ACTIVE') await assertNoOpenOffers(db, id);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const resolvedName = fileName || (file instanceof File ? file.name : '');
  const validated = validateListingFileBytes({
    bytes,
    fileName: resolvedName,
    mimeType: file.type,
  });

  let storeBytes: Uint8Array = bytes;
  let storeMimeType = validated.mimeType;
  let storeSizeBytes = validated.sizeBytes;
  let storageExt = validated.extension;

  if (validated.fileKind === 'IMAGE') {
    const processed = await prepareListingImage(file);
    storeBytes = processed.bytes;
    storeMimeType = processed.mimeType;
    storeSizeBytes = processed.sizeBytes;
    storageExt = '.webp';
  }

  const storageKey = `listing-files/${randomUUID()}${storageExt}`;
  try {
    await storeListingFile(storageKey, storeBytes, storeMimeType);
    const created = await db.$transaction(async (tx) => {
      const current = await lockOwnedListing(tx, actor, id);
      assertListingEditable(current.status, current.moderationStatus);
      assert(
        current.materialType === 'DIGITAL',
        'LISTING_NOT_DIGITAL',
        'Dosya yalnızca dijital ilanlara yüklenebilir.',
        409,
      );
      if (current.status === 'ACTIVE') await assertNoOpenOffers(tx, id);

      const activeCount = await tx.listingFile.count({
        where: { listingId: id, revisionState: { in: ['LIVE', 'PROPOSED'] } },
      });
      assert(
        activeCount < maxListingFiles,
        'FILE_LIMIT',
        'İlana en fazla 5 dosya eklenebilir.',
        409,
      );

      const isApproved = current.moderationStatus === 'APPROVED';
      const row = await tx.listingFile.create({
        data: {
          listingId: id,
          storageKey,
          originalName: validated.safeFileName,
          mimeType: storeMimeType,
          sizeBytes: storeSizeBytes,
          fileKind: validated.fileKind,
          revisionState: isApproved ? 'PROPOSED' : 'LIVE',
        },
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          fileKind: true,
          revisionState: true,
          createdAt: true,
        },
      });

      const now = new Date();
      if (isApproved) {
        const openEdit = await tx.moderationSubmission.findFirst({
          where: { listingId: id, kind: 'EDIT', decision: 'PENDING' },
          select: { snapshot: true },
        });
        const openSnapshot = openEdit ? parseListingSnapshot(openEdit.snapshot) : null;
        const submission = await createUpdatedEditSubmission(tx, actor, current, openSnapshot, now);
        await notifyListingEditSubmitted(tx, actor, { id: current.id, title: current.title }, submission.id);
      } else if (current.moderationStatus === 'PENDING') {
        await createUpdatedInitialSubmission(tx, actor, current, now);
      }

      return row;
    });
    return toListingFile(id, created, true);
  } catch (error) {
    // A lost commit response may leave the file registered.
    const registered = await db.listingFile
      .findUnique({
        where: { storageKey },
        select: { id: true },
      })
      .catch(() => undefined);
    if (registered === null) await discardStoredListingFile(storageKey);
    if (registered === undefined) {
      console.error(JSON.stringify({ level: 'error', event: 'listing_file_registration_unverified' }));
    }
    throw error;
  }
}

export async function deleteListingFile(actor: Actor, listingId: string, fileId: string): Promise<void> {
  const id = marketplaceIdSchema.parse(listingId);
  const fId = marketplaceIdSchema.parse(fileId);
  const discardKey = await db.$transaction(async (tx) => {
    const listing = await lockOwnedListing(tx, actor, id);
    assertListingEditable(listing.status, listing.moderationStatus);
    const file = await tx.listingFile.findFirst({
      where: { id: fId, listingId: id },
      select: { id: true, storageKey: true, revisionState: true },
    });
    assert(file, 'FILE_NOT_FOUND', 'Dosya bulunamadı.', 404);
    if (listing.status === 'ACTIVE') await assertNoOpenOffers(tx, id);

    const now = new Date();

    if (listing.moderationStatus === 'APPROVED') {
      if (file.revisionState === 'PROPOSED_DELETE') {
        return null;
      }

      const openEdit = await tx.moderationSubmission.findFirst({
        where: { listingId: id, kind: 'EDIT', decision: 'PENDING' },
        select: { id: true, snapshot: true },
      });
      const openSnapshot = openEdit ? parseListingSnapshot(openEdit.snapshot) : null;

      if (file.revisionState === 'PROPOSED') {
        if (listing.materialType === 'DIGITAL' || openSnapshot?.materialType === 'DIGITAL') {
          const remainingEffective = await tx.listingFile.count({
            where: {
              listingId: id,
              id: { not: file.id },
              revisionState: { not: 'PROPOSED_DELETE' },
            },
          });
          assert(
            remainingEffective >= 1,
            'FILE_REQUIRED',
            'Dijital ilanda en az 1 dosya bulunmalı. Değiştirmek için önce yeni dosyayı yükle.',
            409,
          );
        }

        await tx.listingFile.delete({ where: { id: file.id } });
        const [remainingPendingImages, remainingPendingFiles] = await Promise.all([
          tx.listingImage.count({
            where: { listingId: id, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
          }),
          tx.listingFile.count({
            where: { listingId: id, revisionState: { in: ['PROPOSED', 'PROPOSED_DELETE'] } },
          }),
        ]);
        const hasTextDiff = openSnapshot ? isSignificantListingEdit(listing, openSnapshot) : false;

        if (remainingPendingImages > 0 || remainingPendingFiles > 0 || hasTextDiff) {
          await createUpdatedEditSubmission(tx, actor, listing, openSnapshot, now);
        } else if (openEdit) {
          await tx.moderationSubmission.update({
            where: { id: openEdit.id },
            data: { decision: 'WITHDRAWN', decidedAt: now },
          });
        }
        return file.storageKey;
      }

      // LIVE file on an APPROVED listing: ensure at least 1 effective file remains and keep live until EDIT approval.
      const remainingEffective = await tx.listingFile.count({
        where: {
          listingId: id,
          id: { not: file.id },
          revisionState: { not: 'PROPOSED_DELETE' },
        },
      });
      assert(
        remainingEffective >= 1,
        'FILE_REQUIRED',
        'Dijital ilanda en az 1 dosya bulunmalı. Değiştirmek için önce yeni dosyayı yükle.',
        409,
      );

      await tx.listingFile.update({
        where: { id: file.id },
        data: { revisionState: 'PROPOSED_DELETE' },
      });
      const submission = await createUpdatedEditSubmission(tx, actor, listing, openSnapshot, now);
      await notifyListingEditSubmitted(tx, actor, { id: listing.id, title: listing.title }, submission.id);
      return null;
    }

    if (listing.moderationStatus === 'PENDING') {
      if (listing.materialType === 'DIGITAL') {
        const remainingLive = await tx.listingFile.count({
          where: { listingId: id, id: { not: file.id }, revisionState: 'LIVE' },
        });
        assert(
          remainingLive >= 1,
          'FILE_REQUIRED',
          'Dijital ilanda en az 1 dosya bulunmalı. Değiştirmek için önce yeni dosyayı yükle.',
          409,
        );
      }
      await tx.listingFile.delete({ where: { id: file.id } });
      await createUpdatedInitialSubmission(tx, actor, listing, now);
      return file.storageKey;
    }

    // DRAFT or REJECTED
    await tx.listingFile.delete({ where: { id: file.id } });
    return file.storageKey;
  });

  if (discardKey) {
    await discardStoredListingFile(discardKey);
  }
}

/**
 * Digital file bytes (verified campus members only; routes enforce requireActor -> 401 for guests).
 * Non-owner non-staff members may only download LIVE/PROPOSED_DELETE files on APPROVED public listings.
 * Owners and campus moderators may download any file of eligible listings. Everyone else gets 404.
 */
export async function downloadListingFile(actor: Actor, listingId: string, fileId: string) {
  await enforceRateLimit(RATE_LIMITS.listingFileDownload, actor.userId);
  const id = marketplaceIdSchema.parse(listingId);
  const fId = marketplaceIdSchema.parse(fileId);

  const file = await db.listingFile.findFirst({
    where: {
      id: fId,
      listingId: id,
      OR: [
        { ...liveFileWhere, listing: publicListingDetailWhere(actor.universityId) },
        { listing: { universityId: actor.universityId, sellerId: actor.userId } },
        ...(isModerator(actor) ? [{ listing: { universityId: actor.universityId } }] : []),
      ],
    },
    select: {
      storageKey: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
    },
  });
  assert(file, 'FILE_NOT_FOUND', 'Dosya bulunamadı.', 404);
  const stored = await readStoredListingFile(file.storageKey, {
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  });
  return { ...stored, originalName: file.originalName };
}
