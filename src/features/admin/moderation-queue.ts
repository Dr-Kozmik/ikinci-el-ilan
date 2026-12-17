import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db, lockForumTopic, lockListing, lockModerationSubmission } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertModerator, type Actor } from '@/lib/permissions';
import { discardStoredListingFile, discardStoredListingImage } from '@/lib/storage';
import { LISTING_CATEGORIES, type ListingCategoryValue } from '@/features/listings/categories';
import { parseForumTopicSnapshot, parseListingSnapshot } from '@/features/moderation/snapshots';
import { createNotification } from '@/features/notifications/service';
import { decodeCursor, encodeCursor, type KeysetBoundary } from './cursor';
import {
  approveSubmissionSchema,
  listModerationQueueQuerySchema,
  rejectSubmissionSchema,
  removeContentSchema,
  submissionIdSchema,
  type ModerationDecisionResultDTO,
  type ModerationQueueItemDTO,
  type ModerationQueuePageDTO,
  type ModerationSubmissionDetailDTO,
  type ModerationSubmissionDiffFieldDTO,
  type ModerationSubmissionFileDTO,
  type ModerationSubmissionImageDTO,
  type ModerationSubmissionTargetCurrentDTO,
  type RemoveContentResultDTO,
} from './moderation-contracts';

const LISTING_CATEGORY_SET = new Set<string>(LISTING_CATEGORIES);

function isListingCategory(value: string): value is ListingCategoryValue {
  return LISTING_CATEGORY_SET.has(value);
}

const personSelect = {
  select: { id: true, name: true, profile: { select: { displayName: true } } },
} as const;

function personOf(user: { id: string; name: string; profile: { displayName: string } | null }) {
  return {
    id: user.id,
    displayName: user.profile?.displayName ?? user.name,
  };
}

function parseSubmissionId(value: string): string {
  const parsed = submissionIdSchema.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);
  return parsed.data;
}

function submittedAtKeysetWhere(
  boundary: KeysetBoundary | null,
  direction: 'asc' | 'desc',
): Prisma.ModerationSubmissionWhereInput | null {
  if (!boundary) return null;
  const op = direction === 'asc' ? 'gt' : 'lt';
  return {
    OR: [
      { submittedAt: { [op]: boundary.createdAt } },
      { submittedAt: boundary.createdAt, id: { [op]: boundary.id } },
    ],
  };
}

function formatCourseLabel(course: { code: string; name: string } | null | undefined): string | null {
  return course ? `${course.code} — ${course.name}` : null;
}

function extractTitleFromRow(row: {
  target: 'LISTING' | 'FORUM_TOPIC';
  snapshot: Prisma.JsonValue;
  listing: { title: string } | null;
  topic: { title: string } | null;
}): string {
  if (row.target === 'LISTING') {
    const snap = parseListingSnapshot(row.snapshot);
    return snap?.title ?? row.listing?.title ?? '';
  }
  const snap = parseForumTopicSnapshot(row.snapshot);
  return snap?.title ?? row.topic?.title ?? '';
}

function extractThumbnailUrl(row: {
  target: 'LISTING' | 'FORUM_TOPIC';
  snapshot: Prisma.JsonValue;
  listing: { images: { id: string; revisionState: 'LIVE' | 'PROPOSED' | 'PROPOSED_DELETE' }[] } | null;
}): string | null {
  if (row.target !== 'LISTING' || !row.listing) return null;
  const existingIds = new Set(row.listing.images.map((img) => img.id));
  const snap = parseListingSnapshot(row.snapshot);
  if (snap) {
    const firstFromSnap = snap.imageIds.find((imageId) => existingIds.has(imageId));
    if (firstFromSnap) return `/api/images/${firstFromSnap}`;
  }
  const firstActive = row.listing.images.find((img) => img.revisionState !== 'PROPOSED_DELETE');
  return firstActive ? `/api/images/${firstActive.id}` : null;
}

export async function listModerationQueue(actor: Actor, rawInput: unknown): Promise<ModerationQueuePageDTO> {
  assertModerator(actor);
  const { target, decision, q, categoryId, departmentId, sort, cursor, limit } = listModerationQueueQuerySchema.parse(
    rawInput ?? {},
  );
  const direction = sort === 'oldest' ? 'asc' : 'desc';

  const andFilters: Prisma.ModerationSubmissionWhereInput[] = [];

  if (q) {
    andFilters.push({
      OR: [
        { listing: { is: { title: { contains: q, mode: 'insensitive' } } } },
        { listing: { is: { description: { contains: q, mode: 'insensitive' } } } },
        { topic: { is: { title: { contains: q, mode: 'insensitive' } } } },
        { topic: { is: { body: { contains: q, mode: 'insensitive' } } } },
        { author: { email: { contains: q, mode: 'insensitive' } } },
        { author: { profile: { is: { displayName: { contains: q, mode: 'insensitive' } } } } },
      ],
    });
  }

  if (categoryId) {
    if (target === 'FORUM_TOPIC') {
      andFilters.push({ topic: { is: { categoryId } } });
    } else if (target === 'LISTING') {
      if (isListingCategory(categoryId)) {
        andFilters.push({ listing: { is: { category: categoryId } } });
      } else {
        andFilters.push({ id: { in: [] } });
      }
    } else if (isListingCategory(categoryId)) {
      andFilters.push({
        OR: [
          { target: 'LISTING', listing: { is: { category: categoryId } } },
          { target: 'FORUM_TOPIC', topic: { is: { categoryId } } },
        ],
      });
    } else {
      andFilters.push({ target: 'FORUM_TOPIC', topic: { is: { categoryId } } });
    }
  }

  if (departmentId) {
    andFilters.push({
      OR: [
        {
          target: 'LISTING',
          OR: [
            { listing: { is: { course: { is: { departmentId } } } } },
            { listing: { is: { seller: { profile: { is: { departmentId } } } } } },
          ],
        },
        {
          target: 'FORUM_TOPIC',
          author: { profile: { is: { departmentId } } },
        },
      ],
    });
  }

  const keyset = submittedAtKeysetWhere(decodeCursor(cursor), direction);
  if (keyset) andFilters.push(keyset);

  const where: Prisma.ModerationSubmissionWhereInput = {
    universityId: actor.universityId,
    decision,
    ...(target ? { target } : {}),
    ...(andFilters.length > 0 ? { AND: andFilters } : {}),
  };

  const rows = await db.moderationSubmission.findMany({
    where,
    orderBy: [{ submittedAt: direction }, { id: direction }],
    take: limit + 1,
    select: {
      id: true,
      target: true,
      kind: true,
      decision: true,
      revision: true,
      listingId: true,
      topicId: true,
      snapshot: true,
      reason: true,
      submittedAt: true,
      decidedAt: true,
      author: {
        select: {
          id: true,
          name: true,
          emailVerified: true,
          profile: { select: { displayName: true, emailVerifiedAt: true } },
        },
      },
      decidedBy: personSelect,
      listing: {
        select: {
          id: true,
          title: true,
          images: {
            orderBy: [{ order: 'asc' }, { id: 'asc' }],
            select: { id: true, revisionState: true },
          },
        },
      },
      topic: {
        select: { id: true, title: true },
      },
    },
  });

  const page = rows.slice(0, limit);
  const nextCursor =
    rows.length > limit
      ? encodeCursor({ createdAt: page[page.length - 1].submittedAt, id: page[page.length - 1].id })
      : null;
  const nowMs = Date.now();

  const items: ModerationQueueItemDTO[] = page.map((row) => ({
    id: row.id,
    target: row.target,
    kind: row.kind,
    decision: row.decision,
    revision: row.revision,
    targetId: row.target === 'LISTING' ? (row.listingId ?? '') : (row.topicId ?? ''),
    title: extractTitleFromRow(row),
    author: {
      id: row.author.id,
      displayName: row.author.profile?.displayName ?? row.author.name,
      emailVerified: Boolean(row.author.emailVerified || row.author.profile?.emailVerifiedAt),
    },
    submittedAt: row.submittedAt.toISOString(),
    waitingMs: row.decision === 'PENDING' ? Math.max(0, nowMs - row.submittedAt.getTime()) : 0,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    decidedBy: row.decidedBy ? personOf(row.decidedBy) : null,
    reason: row.reason,
    thumbnailUrl: extractThumbnailUrl(row),
  }));

  return { items, nextCursor };
}

export async function getModerationSubmission(
  actor: Actor,
  submissionId: string,
): Promise<ModerationSubmissionDetailDTO> {
  assertModerator(actor);
  const id = parseSubmissionId(submissionId);

  const row = await db.moderationSubmission.findFirst({
    where: { id, universityId: actor.universityId },
    select: {
      id: true,
      target: true,
      kind: true,
      decision: true,
      revision: true,
      listingId: true,
      topicId: true,
      snapshot: true,
      reason: true,
      internalNote: true,
      submittedAt: true,
      decidedAt: true,
      author: {
        select: {
          id: true,
          name: true,
          emailVerified: true,
          profile: {
            select: {
              displayName: true,
              emailVerifiedAt: true,
              department: { select: { name: true } },
            },
          },
        },
      },
      decidedBy: personSelect,
      listing: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          materialType: true,
          condition: true,
          rightsConfirmedAt: true,
          courseId: true,
          priceMode: true,
          status: true,
          moderationStatus: true,
          publishedAt: true,
          submittedAt: true,
          rejectionReason: true,
          removalReason: true,
          course: {
            select: {
              id: true,
              code: true,
              name: true,
              department: { select: { name: true } },
            },
          },
          images: {
            orderBy: [{ order: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              order: true,
              moderationStatus: true,
              revisionState: true,
            },
          },
          files: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              originalName: true,
              mimeType: true,
              sizeBytes: true,
              fileKind: true,
              revisionState: true,
            },
          },
        },
      },
      topic: {
        select: {
          id: true,
          title: true,
          body: true,
          categoryId: true,
          status: true,
          moderationStatus: true,
          publishedAt: true,
          submittedAt: true,
          rejectionReason: true,
          removalReason: true,
          category: { select: { id: true, name: true } },
          attachments: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true, originalName: true, mimeType: true, sizeBytes: true, kind: true, revisionState: true },
          },
        },
      },
    },
  });

  if (!row) throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);

  const historyWhere: Prisma.ModerationSubmissionWhereInput =
    row.target === 'LISTING' && row.listingId
      ? { universityId: actor.universityId, listingId: row.listingId }
      : row.target === 'FORUM_TOPIC' && row.topicId
        ? { universityId: actor.universityId, topicId: row.topicId }
        : { id: row.id };

  const historyRows = await db.moderationSubmission.findMany({
    where: historyWhere,
    orderBy: [{ revision: 'desc' }, { submittedAt: 'desc' }],
    select: {
      id: true,
      kind: true,
      revision: true,
      decision: true,
      reason: true,
      internalNote: true,
      submittedAt: true,
      decidedAt: true,
      decidedBy: personSelect,
    },
  });

  let targetCurrent: ModerationSubmissionTargetCurrentDTO | null = null;
  const diff: ModerationSubmissionDiffFieldDTO[] = [];
  let images: ModerationSubmissionImageDTO[] = [];
  let files: ModerationSubmissionFileDTO[] = [];
  let parsedSnapshot: ModerationSubmissionDetailDTO['submission']['snapshot'];

  if (row.target === 'LISTING') {
    const snap = parseListingSnapshot(row.snapshot);
    parsedSnapshot =
      snap ??
      (row.snapshot && typeof row.snapshot === 'object' && !Array.isArray(row.snapshot)
        ? (row.snapshot as Record<string, unknown>)
        : {});

    if (row.listing) {
      const live = row.listing;
      targetCurrent = {
        target: 'LISTING',
        id: live.id,
        title: live.title,
        description: live.description,
        category: live.category,
        materialType: live.materialType,
        condition: live.condition,
        rightsConfirmedAt: live.rightsConfirmedAt ? live.rightsConfirmedAt.toISOString() : null,
        courseId: live.courseId,
        courseCode: live.course?.code ?? null,
        courseName: live.course?.name ?? null,
        departmentName: live.course?.department?.name ?? null,
        priceMode: live.priceMode,
        status: live.status,
        moderationStatus: live.moderationStatus,
        publishedAt: live.publishedAt ? live.publishedAt.toISOString() : null,
        submittedAt: live.submittedAt ? live.submittedAt.toISOString() : null,
        rejectionReason: live.rejectionReason,
        removalReason: live.removalReason,
      };
      images = live.images.map((img) => ({
        id: img.id,
        imageUrl: `/api/images/${img.id}`,
        order: img.order,
        moderationStatus: img.moderationStatus,
        revisionState: img.revisionState,
      }));
      files = live.files.map((file) => ({
        id: file.id,
        originalName: file.originalName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        fileKind: file.fileKind,
        downloadUrl: `/api/listings/${live.id}/files/${file.id}`,
        revisionState: file.revisionState,
      }));

      if (row.kind === 'EDIT' && snap) {
        if (live.title !== snap.title) {
          diff.push({ field: 'title', label: 'Başlık', before: live.title, after: snap.title });
        }
        if (live.description !== snap.description) {
          diff.push({ field: 'description', label: 'Açıklama', before: live.description, after: snap.description });
        }
        if (live.category !== snap.category) {
          diff.push({ field: 'category', label: 'Kategori', before: live.category, after: snap.category });
        }
        if (live.materialType !== snap.materialType) {
          diff.push({
            field: 'materialType',
            label: 'Materyal tipi',
            before: live.materialType,
            after: snap.materialType,
          });
        }
        if (live.condition !== snap.condition) {
          diff.push({ field: 'condition', label: 'Durum', before: live.condition, after: snap.condition });
        }
        if (live.priceMode !== snap.priceMode) {
          diff.push({ field: 'priceMode', label: 'Paylaşım türü', before: live.priceMode, after: snap.priceMode });
        }
        if (live.courseId !== snap.courseId) {
          const snapCourse = snap.courseId
            ? await db.course.findFirst({
                where: { id: snap.courseId, universityId: actor.universityId },
                select: { code: true, name: true },
              })
            : null;
          diff.push({
            field: 'courseId',
            label: 'Ders',
            before: formatCourseLabel(live.course),
            after: formatCourseLabel(snapCourse) ?? snap.courseId,
          });
        }
        const liveImageIds = live.images
          .filter((img) => img.revisionState !== 'PROPOSED')
          .map((img) => img.id);
        const imagesChanged =
          (snap.proposedImageIds && snap.proposedImageIds.length > 0) ||
          (snap.deletedImageIds && snap.deletedImageIds.length > 0) ||
          liveImageIds.join(',') !== snap.imageIds.join(',');
        if (imagesChanged) {
          diff.push({
            field: 'images',
            label: 'Görseller',
            before: liveImageIds.length > 0 ? liveImageIds.join(', ') : null,
            after: snap.imageIds.length > 0 ? snap.imageIds.join(', ') : null,
          });
        }
        const liveFileIds = live.files
          .filter((file) => file.revisionState !== 'PROPOSED')
          .map((file) => file.id);
        const filesChanged =
          (snap.proposedFileIds && snap.proposedFileIds.length > 0) ||
          (snap.deletedFileIds && snap.deletedFileIds.length > 0) ||
          liveFileIds.join(',') !== snap.fileIds.join(',');
        if (filesChanged) {
          const fileNameById = new Map(live.files.map((file) => [file.id, file.originalName]));
          const formatFileList = (ids: string[]) =>
            ids.length > 0 ? ids.map((fileId) => fileNameById.get(fileId) ?? fileId).join(', ') : null;
          diff.push({
            field: 'files',
            label: 'Dosyalar',
            before: formatFileList(liveFileIds),
            after: formatFileList(snap.fileIds),
          });
        }
      }
    }
  } else {
    const snap = parseForumTopicSnapshot(row.snapshot);
    parsedSnapshot =
      snap ??
      (row.snapshot && typeof row.snapshot === 'object' && !Array.isArray(row.snapshot)
        ? (row.snapshot as Record<string, unknown>)
        : {});

    if (row.topic) {
      const live = row.topic;
      targetCurrent = {
        target: 'FORUM_TOPIC',
        id: live.id,
        title: live.title,
        body: live.body,
        categoryId: live.categoryId,
        categoryName: live.category.name,
        status: live.status,
        moderationStatus: live.moderationStatus,
        publishedAt: live.publishedAt ? live.publishedAt.toISOString() : null,
        submittedAt: live.submittedAt ? live.submittedAt.toISOString() : null,
        rejectionReason: live.rejectionReason,
        removalReason: live.removalReason,
      };
      files = live.attachments.map((att) => ({
        id: att.id,
        originalName: att.originalName,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        fileKind: att.kind,
        downloadUrl: `/api/forum/attachments/${att.id}?download=1`,
        revisionState: att.revisionState,
      }));

      if (row.kind === 'EDIT' && snap) {
        const attachmentChanges = live.attachments.filter((att) => att.revisionState !== 'LIVE');
        if (attachmentChanges.length > 0) {
          diff.push({
            field: 'attachments',
            label: 'Ekler',
            before: live.attachments
              .filter((att) => att.revisionState !== 'PROPOSED')
              .map((att) => att.originalName)
              .join(', ') || '—',
            after: live.attachments
              .filter((att) => att.revisionState !== 'PROPOSED_DELETE')
              .map((att) => att.originalName)
              .join(', ') || '—',
          });
        }
        if (live.title !== snap.title) {
          diff.push({ field: 'title', label: 'Başlık', before: live.title, after: snap.title });
        }
        if (live.body !== snap.body) {
          diff.push({ field: 'body', label: 'İçerik', before: live.body, after: snap.body });
        }
        if (live.categoryId !== snap.categoryId) {
          diff.push({
            field: 'categoryId',
            label: 'Kategori',
            before: live.category.name,
            after: snap.categoryName ?? snap.categoryId,
          });
        }
      }
    }
  }

  return {
    submission: {
      id: row.id,
      target: row.target,
      kind: row.kind,
      decision: row.decision,
      revision: row.revision,
      targetId: row.target === 'LISTING' ? (row.listingId ?? '') : (row.topicId ?? ''),
      snapshot: parsedSnapshot,
      reason: row.reason,
      internalNote: row.internalNote,
      submittedAt: row.submittedAt.toISOString(),
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      decidedBy: row.decidedBy ? personOf(row.decidedBy) : null,
    },
    author: {
      id: row.author.id,
      displayName: row.author.profile?.displayName ?? row.author.name,
      emailVerified: Boolean(row.author.emailVerified || row.author.profile?.emailVerifiedAt),
      emailVerifiedAt: row.author.profile?.emailVerifiedAt
        ? row.author.profile.emailVerifiedAt.toISOString()
        : null,
      departmentName: row.author.profile?.department?.name ?? null,
    },
    targetCurrent,
    diff,
    images,
    files,
    history: historyRows.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      revision: entry.revision,
      decision: entry.decision,
      reason: entry.reason,
      internalNote: entry.internalNote,
      submittedAt: entry.submittedAt.toISOString(),
      decidedAt: entry.decidedAt ? entry.decidedAt.toISOString() : null,
      decidedBy: entry.decidedBy ? personOf(entry.decidedBy) : null,
    })),
  };
}

export async function approveSubmission(
  actor: Actor,
  submissionId: string,
  rawInput: unknown,
): Promise<ModerationDecisionResultDTO> {
  assertModerator(actor);
  const { expectedRevision } = approveSubmissionSchema.parse(rawInput);
  const id = parseSubmissionId(submissionId);
  const deletedStorageKeys: string[] = [];
  const deletedFileStorageKeys: string[] = [];

  const result = await db.$transaction(async (tx) => {
    const ref = await tx.moderationSubmission.findFirst({
      where: { id, universityId: actor.universityId },
      select: { id: true, target: true, listingId: true, topicId: true },
    });
    if (!ref) throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);

    // Acquire target row lock before submission row lock to match edit/publish lock order and avoid deadlocks.
    if (ref.target === 'LISTING' && ref.listingId) {
      await lockListing(tx, ref.listingId);
    } else if (ref.target === 'FORUM_TOPIC' && ref.topicId) {
      await lockForumTopic(tx, ref.topicId);
    }

    if (!(await lockModerationSubmission(tx, id, actor.universityId))) {
      throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);
    }

    const submission = await tx.moderationSubmission.findUnique({
      where: { id },
      select: {
        id: true,
        universityId: true,
        target: true,
        kind: true,
        decision: true,
        revision: true,
        listingId: true,
        topicId: true,
        authorId: true,
        snapshot: true,
      },
    });
    if (!submission || submission.universityId !== actor.universityId) {
      throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);
    }

    if (submission.decision !== 'PENDING' || submission.revision !== expectedRevision) {
      throw new AppError('STALE_SUBMISSION', 'Bu gönderim artık güncel değil veya zaten işlendi.', 409);
    }

    const now = new Date();
    await tx.moderationSubmission.update({
      where: { id: submission.id },
      data: {
        decision: 'APPROVED',
        decidedAt: now,
        decidedById: actor.userId,
      },
    });

    let targetId: string;
    let publishedAt: string | null = null;
    let notifTitle: string;
    let notifBody: string;
    let notifHref: string;

    if (submission.target === 'LISTING') {
      if (!submission.listingId) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      const listing = await tx.listing.findFirst({
        where: { id: submission.listingId, universityId: actor.universityId },
        select: { id: true, title: true, status: true, publishedAt: true, sellerId: true },
      });
      if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      targetId = listing.id;

      if (submission.kind === 'INITIAL') {
        await tx.listing.update({
          where: { id: listing.id },
          data: {
            moderationStatus: 'APPROVED',
            publishedAt: now,
            moderatedAt: now,
            moderatedById: actor.userId,
            rejectionReason: null,
            removalReason: null,
            ...(listing.status !== 'ACTIVE' ? { status: 'ACTIVE' } : {}),
          },
        });
        await tx.listingImage.updateMany({
          where: {
            listingId: listing.id,
            revisionState: 'LIVE',
            moderationStatus: 'PENDING',
          },
          data: {
            moderationStatus: 'APPROVED',
            reviewedAt: now,
            reviewedById: actor.userId,
          },
        });
        publishedAt = now.toISOString();
        notifTitle = 'İlanın onaylandı ve yayında';
        notifBody = `“${listing.title}” ilanın onaylandı ve yayında.`;
        notifHref = `/ilan/${listing.id}`;
      } else {
        const snap = parseListingSnapshot(submission.snapshot);
        if (!snap) throw new AppError('INVALID_SNAPSHOT', 'Gönderim verisi geçersiz.', 409);

        if (snap.materialType === 'DIGITAL') {
          const remainingFiles = await tx.listingFile.count({
            where: {
              listingId: listing.id,
              revisionState: { in: ['LIVE', 'PROPOSED'] },
            },
          });
          if (remainingFiles < 1) {
            throw new AppError('INVALID_SNAPSHOT', 'Dijital ilanda en az 1 dosya bulunmalı.', 409);
          }
        }

        await tx.listing.update({
          where: { id: listing.id },
          data: {
            title: snap.title,
            description: snap.description,
            category: snap.category,
            materialType: snap.materialType,
            condition: snap.condition,
            courseId: snap.courseId,
            priceMode: snap.priceMode,
            moderatedAt: now,
            moderatedById: actor.userId,
          },
        });

        const toDelete = await tx.listingImage.findMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
          select: { id: true, storageKey: true },
        });
        if (toDelete.length > 0) {
          await tx.listingImage.deleteMany({
            where: { id: { in: toDelete.map((img) => img.id) } },
          });
          for (const img of toDelete) deletedStorageKeys.push(img.storageKey);
        }

        await tx.listingImage.updateMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED' },
          data: {
            revisionState: 'LIVE',
            pendingSubmissionId: null,
            moderationStatus: 'APPROVED',
            reviewedAt: now,
            reviewedById: actor.userId,
          },
        });

        const toDeleteFiles = await tx.listingFile.findMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
          select: { id: true, storageKey: true },
        });
        if (toDeleteFiles.length > 0) {
          await tx.listingFile.deleteMany({
            where: { id: { in: toDeleteFiles.map((file) => file.id) } },
          });
          for (const file of toDeleteFiles) deletedFileStorageKeys.push(file.storageKey);
        }

        await tx.listingFile.updateMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED' },
          data: {
            revisionState: 'LIVE',
            pendingSubmissionId: null,
          },
        });

        publishedAt = listing.publishedAt ? listing.publishedAt.toISOString() : null;
        notifTitle = 'Düzenlemen onaylandı';
        notifBody = 'Düzenlemen onaylandı, ilanın güncellendi.';
        notifHref = `/ilan/${listing.id}`;
      }
    } else {
      if (!submission.topicId) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      const topic = await tx.forumTopic.findFirst({
        where: { id: submission.topicId, universityId: actor.universityId },
        select: { id: true, title: true, status: true, publishedAt: true, authorId: true },
      });
      if (!topic) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      targetId = topic.id;

      if (submission.kind === 'INITIAL') {
        await tx.forumTopic.update({
          where: { id: topic.id },
          data: {
            moderationStatus: 'APPROVED',
            publishedAt: now,
            moderatedAt: now,
            moderatedById: actor.userId,
            rejectionReason: null,
            removalReason: null,
            ...(topic.status === 'HIDDEN' ? { status: 'OPEN' } : {}),
          },
        });
        publishedAt = now.toISOString();
        notifTitle = 'Konun onaylandı';
        notifBody = `“${topic.title}” konun onaylandı ve yayında.`;
        notifHref = `/forum/konu/${topic.id}`;
      } else {
        const snap = parseForumTopicSnapshot(submission.snapshot);
        if (!snap) throw new AppError('INVALID_SNAPSHOT', 'Gönderim verisi geçersiz.', 409);

        await tx.forumTopic.update({
          where: { id: topic.id },
          data: {
            title: snap.title,
            body: snap.body,
            editedAt: now,
            moderatedAt: now,
            moderatedById: actor.userId,
          },
        });
        // Apply proposed attachment changes: removals disappear, additions go live.
        const removedAttachments = await tx.forumAttachment.findMany({
          where: { topicId: topic.id, revisionState: 'PROPOSED_DELETE' },
          select: { id: true, storageKey: true },
        });
        if (removedAttachments.length > 0) {
          await tx.forumAttachment.deleteMany({ where: { id: { in: removedAttachments.map((att) => att.id) } } });
          for (const att of removedAttachments) deletedFileStorageKeys.push(att.storageKey);
        }
        await tx.forumAttachment.updateMany({
          where: { topicId: topic.id, revisionState: 'PROPOSED' },
          data: { revisionState: 'LIVE', pendingSubmissionId: null },
        });
        publishedAt = topic.publishedAt ? topic.publishedAt.toISOString() : null;
        notifTitle = 'Konu düzenlemen onaylandı';
        notifBody = 'Düzenlemen onaylandı, konun güncellendi.';
        notifHref = `/forum/konu/${topic.id}`;
      }
    }

    const actionType = submission.target === 'LISTING' ? 'APPROVE_LISTING' : 'APPROVE_TOPIC';
    await tx.moderationAction.create({
      data: {
        moderatorId: actor.userId,
        submissionId: submission.id,
        action: actionType,
        reason: 'Onaylandı',
      },
    });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: actionType,
      targetType: submission.target,
      targetId,
      reason: 'Onaylandı',
      meta: {
        submissionId: submission.id,
        revision: submission.revision,
        kind: submission.kind,
      },
    });
    await createNotification(tx, {
      userId: submission.authorId,
      type: 'MODERATION',
      title: notifTitle,
      body: notifBody,
      href: notifHref,
    });

    return {
      ok: true as const,
      submissionId: submission.id,
      decision: 'APPROVED' as const,
      target: submission.target,
      targetId,
      kind: submission.kind,
      publishedAt,
    };
  });

  if (deletedStorageKeys.length > 0) {
    await Promise.all(deletedStorageKeys.map((key) => discardStoredListingImage(key)));
  }
  if (deletedFileStorageKeys.length > 0) {
    await Promise.all(deletedFileStorageKeys.map((key) => discardStoredListingFile(key)));
  }

  return result;
}

export async function rejectSubmission(
  actor: Actor,
  submissionId: string,
  rawInput: unknown,
): Promise<ModerationDecisionResultDTO> {
  assertModerator(actor);
  const { expectedRevision, reason, internalNote } = rejectSubmissionSchema.parse(rawInput);
  const id = parseSubmissionId(submissionId);
  const deletedStorageKeys: string[] = [];
  const deletedFileStorageKeys: string[] = [];

  const result = await db.$transaction(async (tx) => {
    const ref = await tx.moderationSubmission.findFirst({
      where: { id, universityId: actor.universityId },
      select: { id: true, target: true, listingId: true, topicId: true },
    });
    if (!ref) throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);

    if (ref.target === 'LISTING' && ref.listingId) {
      await lockListing(tx, ref.listingId);
    } else if (ref.target === 'FORUM_TOPIC' && ref.topicId) {
      await lockForumTopic(tx, ref.topicId);
    }

    if (!(await lockModerationSubmission(tx, id, actor.universityId))) {
      throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);
    }

    const submission = await tx.moderationSubmission.findUnique({
      where: { id },
      select: {
        id: true,
        universityId: true,
        target: true,
        kind: true,
        decision: true,
        revision: true,
        listingId: true,
        topicId: true,
        authorId: true,
      },
    });
    if (!submission || submission.universityId !== actor.universityId) {
      throw new AppError('NOT_FOUND', 'Gönderim bulunamadı.', 404);
    }

    if (submission.decision !== 'PENDING' || submission.revision !== expectedRevision) {
      throw new AppError('STALE_SUBMISSION', 'Bu gönderim artık güncel değil veya zaten işlendi.', 409);
    }

    const now = new Date();
    await tx.moderationSubmission.update({
      where: { id: submission.id },
      data: {
        decision: 'REJECTED',
        reason,
        internalNote: internalNote ?? null,
        decidedAt: now,
        decidedById: actor.userId,
      },
    });

    let targetId: string;
    let notifTitle: string;
    let notifBody: string;
    let notifHref: string;

    if (submission.target === 'LISTING') {
      if (!submission.listingId) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      const listing = await tx.listing.findFirst({
        where: { id: submission.listingId, universityId: actor.universityId },
        select: { id: true },
      });
      if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      targetId = listing.id;

      if (submission.kind === 'INITIAL') {
        await tx.listing.update({
          where: { id: listing.id },
          data: {
            moderationStatus: 'REJECTED',
            rejectionReason: reason,
            moderatedAt: now,
            moderatedById: actor.userId,
          },
        });
        notifTitle = 'İlanın reddedildi';
        notifBody = `İlanın reddedildi: ${reason}`;
        notifHref = '/profil/ilanlarim?tab=rejected';
      } else {
        // EDIT rejection: leave the live Listing untouched, clean up proposed image and file changes.
        const proposedImages = await tx.listingImage.findMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED' },
          select: { id: true, storageKey: true },
        });
        if (proposedImages.length > 0) {
          await tx.listingImage.deleteMany({
            where: { id: { in: proposedImages.map((img) => img.id) } },
          });
          for (const img of proposedImages) deletedStorageKeys.push(img.storageKey);
        }
        await tx.listingImage.updateMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
          data: { revisionState: 'LIVE', pendingSubmissionId: null },
        });

        const proposedFiles = await tx.listingFile.findMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED' },
          select: { id: true, storageKey: true },
        });
        if (proposedFiles.length > 0) {
          await tx.listingFile.deleteMany({
            where: { id: { in: proposedFiles.map((file) => file.id) } },
          });
          for (const file of proposedFiles) deletedFileStorageKeys.push(file.storageKey);
        }
        await tx.listingFile.updateMany({
          where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
          data: { revisionState: 'LIVE', pendingSubmissionId: null },
        });

        notifTitle = 'Düzenlemen reddedildi';
        notifBody = `Düzenlemen reddedildi: ${reason}`;
        notifHref = `/ilan/${listing.id}/duzenle`;
      }
    } else {
      if (!submission.topicId) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      const topic = await tx.forumTopic.findFirst({
        where: { id: submission.topicId, universityId: actor.universityId },
        select: { id: true },
      });
      if (!topic) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      targetId = topic.id;

      if (submission.kind === 'INITIAL') {
        await tx.forumTopic.update({
          where: { id: topic.id },
          data: {
            moderationStatus: 'REJECTED',
            rejectionReason: reason,
            moderatedAt: now,
            moderatedById: actor.userId,
          },
        });
        notifTitle = 'Konun reddedildi';
        notifBody = `Konun reddedildi: ${reason}`;
        notifHref = `/forum/konu/${topic.id}`;
      } else {
        // EDIT rejection: leave the live ForumTopic untouched; discard proposed attachments, keep live ones.
        const proposedAttachments = await tx.forumAttachment.findMany({
          where: { topicId: topic.id, revisionState: 'PROPOSED' },
          select: { id: true, storageKey: true },
        });
        if (proposedAttachments.length > 0) {
          await tx.forumAttachment.deleteMany({ where: { id: { in: proposedAttachments.map((att) => att.id) } } });
          for (const att of proposedAttachments) deletedFileStorageKeys.push(att.storageKey);
        }
        await tx.forumAttachment.updateMany({
          where: { topicId: topic.id, revisionState: 'PROPOSED_DELETE' },
          data: { revisionState: 'LIVE', pendingSubmissionId: null },
        });
        notifTitle = 'Konu düzenlemen reddedildi';
        notifBody = `Düzenlemen reddedildi: ${reason}`;
        notifHref = `/forum/konu/${topic.id}`;
      }
    }

    const actionType = submission.target === 'LISTING' ? 'REJECT_LISTING' : 'REJECT_TOPIC';
    await tx.moderationAction.create({
      data: {
        moderatorId: actor.userId,
        submissionId: submission.id,
        action: actionType,
        reason,
      },
    });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: actionType,
      targetType: submission.target,
      targetId,
      reason,
      meta: {
        submissionId: submission.id,
        revision: submission.revision,
        kind: submission.kind,
      },
    });
    await createNotification(tx, {
      userId: submission.authorId,
      type: 'MODERATION',
      title: notifTitle,
      body: notifBody,
      href: notifHref,
    });

    return {
      ok: true as const,
      submissionId: submission.id,
      decision: 'REJECTED' as const,
      target: submission.target,
      targetId,
      kind: submission.kind,
      reason,
    };
  });

  if (deletedStorageKeys.length > 0) {
    await Promise.all(deletedStorageKeys.map((key) => discardStoredListingImage(key)));
  }
  if (deletedFileStorageKeys.length > 0) {
    await Promise.all(deletedFileStorageKeys.map((key) => discardStoredListingFile(key)));
  }

  return result;
}

export async function removeContent(actor: Actor, rawInput: unknown): Promise<RemoveContentResultDTO> {
  assertModerator(actor);
  const { target, id, reason } = removeContentSchema.parse(rawInput);
  const deletedStorageKeys: string[] = [];
  const deletedFileStorageKeys: string[] = [];

  const result = await db.$transaction(async (tx) => {
    const now = new Date();

    if (target === 'LISTING') {
      if (!(await lockListing(tx, id))) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      const listing = await tx.listing.findFirst({
        where: { id, universityId: actor.universityId },
        select: { id: true, title: true, status: true, moderationStatus: true, sellerId: true },
      });
      if (!listing) throw new AppError('NOT_FOUND', 'İlan bulunamadı.', 404);
      if (listing.status === 'DELETED') {
        throw new AppError('LISTING_DELETED', 'İlan sahibi tarafından silindi; üzerinde işlem yapılamaz.', 409);
      }
      if (listing.status === 'DRAFT' || listing.moderationStatus === 'DRAFT') {
        throw new AppError('INVALID_STATE', 'Taslak ilanlar kaldırılamaz.', 409);
      }
      if (listing.moderationStatus === 'REMOVED') {
        throw new AppError('ALREADY_REMOVED', 'İlan zaten yayından kaldırılmış.', 409);
      }

      await tx.listing.update({
        where: { id: listing.id },
        data: {
          moderationStatus: 'REMOVED',
          status: 'HIDDEN',
          removalReason: reason,
          moderatedAt: now,
          moderatedById: actor.userId,
        },
      });
      await tx.moderationSubmission.updateMany({
        where: { listingId: listing.id, decision: 'PENDING' },
        data: { decision: 'WITHDRAWN', decidedAt: now, decidedById: actor.userId },
      });

      const proposedImages = await tx.listingImage.findMany({
        where: { listingId: listing.id, revisionState: 'PROPOSED' },
        select: { id: true, storageKey: true },
      });
      if (proposedImages.length > 0) {
        await tx.listingImage.deleteMany({
          where: { id: { in: proposedImages.map((img) => img.id) } },
        });
        for (const img of proposedImages) deletedStorageKeys.push(img.storageKey);
      }
      await tx.listingImage.updateMany({
        where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
        data: { revisionState: 'LIVE', pendingSubmissionId: null },
      });

      const proposedFiles = await tx.listingFile.findMany({
        where: { listingId: listing.id, revisionState: 'PROPOSED' },
        select: { id: true, storageKey: true },
      });
      if (proposedFiles.length > 0) {
        await tx.listingFile.deleteMany({
          where: { id: { in: proposedFiles.map((file) => file.id) } },
        });
        for (const file of proposedFiles) deletedFileStorageKeys.push(file.storageKey);
      }
      await tx.listingFile.updateMany({
        where: { listingId: listing.id, revisionState: 'PROPOSED_DELETE' },
        data: { revisionState: 'LIVE', pendingSubmissionId: null },
      });

      await tx.moderationAction.create({
        data: {
          moderatorId: actor.userId,
          action: 'REMOVE_LISTING',
          reason,
        },
      });
      await writeAudit(tx, {
        universityId: actor.universityId,
        actorId: actor.userId,
        action: 'REMOVE_LISTING',
        targetType: 'LISTING',
        targetId: listing.id,
        reason,
        meta: {
          previousStatus: listing.status,
          previousModerationStatus: listing.moderationStatus,
          status: 'HIDDEN',
          moderationStatus: 'REMOVED',
        },
      });
      await createNotification(tx, {
        userId: listing.sellerId,
        type: 'MODERATION',
        title: 'İlanın yayından kaldırıldı',
        body: `“${listing.title}” ilanın yayından kaldırıldı: ${reason}`,
        href: '/profil/ilanlarim?tab=removed',
      });

      return {
        ok: true as const,
        target: 'LISTING' as const,
        id: listing.id,
        status: 'HIDDEN',
        moderationStatus: 'REMOVED' as const,
        reason,
      };
    }

    if (target === 'FORUM_TOPIC') {
      if (!(await lockForumTopic(tx, id))) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      const topic = await tx.forumTopic.findFirst({
        where: { id, universityId: actor.universityId },
        select: { id: true, title: true, status: true, moderationStatus: true, authorId: true },
      });
      if (!topic) throw new AppError('NOT_FOUND', 'Konu bulunamadı.', 404);
      if (topic.moderationStatus === 'REMOVED') {
        throw new AppError('ALREADY_REMOVED', 'Konu zaten yayından kaldırılmış.', 409);
      }

      await tx.forumTopic.update({
        where: { id: topic.id },
        data: {
          moderationStatus: 'REMOVED',
          status: 'HIDDEN',
          pinned: false,
          removalReason: reason,
          moderatedAt: now,
          moderatedById: actor.userId,
        },
      });
      await tx.moderationSubmission.updateMany({
        where: { topicId: topic.id, decision: 'PENDING' },
        data: { decision: 'WITHDRAWN', decidedAt: now, decidedById: actor.userId },
      });

      await tx.moderationAction.create({
        data: {
          moderatorId: actor.userId,
          action: 'REMOVE_TOPIC',
          reason,
        },
      });
      await writeAudit(tx, {
        universityId: actor.universityId,
        actorId: actor.userId,
        action: 'REMOVE_TOPIC',
        targetType: 'FORUM_TOPIC',
        targetId: topic.id,
        reason,
        meta: {
          previousStatus: topic.status,
          previousModerationStatus: topic.moderationStatus,
          status: 'HIDDEN',
          moderationStatus: 'REMOVED',
        },
      });
      await createNotification(tx, {
        userId: topic.authorId,
        type: 'MODERATION',
        title: 'Konun yayından kaldırıldı',
        body: `“${topic.title}” konun yayından kaldırıldı: ${reason}`,
        href: `/forum/konu/${topic.id}`,
      });

      return {
        ok: true as const,
        target: 'FORUM_TOPIC' as const,
        id: topic.id,
        status: 'HIDDEN',
        moderationStatus: 'REMOVED' as const,
        reason,
      };
    }

    // FORUM_POST
    const post = await tx.forumPost.findFirst({
      where: { id, topic: { universityId: actor.universityId } },
      select: { id: true, status: true, authorId: true, topicId: true, topic: { select: { title: true } } },
    });
    if (!post) throw new AppError('NOT_FOUND', 'Yanıt bulunamadı.', 404);

    const { count } = await tx.forumPost.updateMany({
      where: { id: post.id, status: 'VISIBLE' },
      data: { status: 'HIDDEN' },
    });
    if (count === 0) {
      throw new AppError('ALREADY_REMOVED', 'Yanıt zaten yayından kaldırılmış.', 409);
    }

    await tx.moderationAction.create({
      data: {
        moderatorId: actor.userId,
        action: 'REMOVE_POST',
        reason,
      },
    });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'REMOVE_POST',
      targetType: 'FORUM_POST',
      targetId: post.id,
      reason,
      meta: {
        previousStatus: post.status,
        status: 'HIDDEN',
        topicId: post.topicId,
      },
    });
    await createNotification(tx, {
      userId: post.authorId,
      type: 'MODERATION',
      title: 'Yanıtın yayından kaldırıldı',
      body: `“${post.topic.title}” konusundaki yanıtın yayından kaldırıldı: ${reason}`,
      href: `/forum/konu/${post.topicId}`,
    });

    return {
      ok: true as const,
      target: 'FORUM_POST' as const,
      id: post.id,
      status: 'HIDDEN',
      reason,
    };
  });

  if (deletedStorageKeys.length > 0) {
    await Promise.all(deletedStorageKeys.map((key) => discardStoredListingImage(key)));
  }
  if (deletedFileStorageKeys.length > 0) {
    await Promise.all(deletedFileStorageKeys.map((key) => discardStoredListingFile(key)));
  }

  return result;
}
