import { z } from 'zod';
import {
  LISTING_CATEGORIES,
  LISTING_MATERIAL_TYPES,
  type ListingCategoryValue,
  type ListingMaterialTypeValue,
} from '@/features/listings/categories';

/**
 * Shared ModerationSubmission.snapshot contracts for LISTING and FORUM_TOPIC targets.
 * Pure module shared by listing service, forum service, and admin moderation queue.
 */

export const listingSnapshotSchema = z.object({
  title: z.string(),
  description: z.string(),
  category: z.enum(LISTING_CATEGORIES),
  materialType: z.enum(LISTING_MATERIAL_TYPES).default('PHYSICAL'),
  condition: z.enum(['LIKE_NEW', 'GOOD', 'FAIR']).nullable(),
  courseId: z.string().nullable(),
  priceMode: z.enum(['FIXED', 'NEGOTIABLE', 'FREE', 'SWAP']).default('FREE'),
  imageIds: z.array(z.string()).default([]),
  proposedImageIds: z.array(z.string()).optional(),
  deletedImageIds: z.array(z.string()).optional(),
  fileIds: z.array(z.string()).default([]),
  proposedFileIds: z.array(z.string()).optional(),
  deletedFileIds: z.array(z.string()).optional(),
});

export type ListingSnapshot = z.infer<typeof listingSnapshotSchema>;

export const forumTopicSnapshotSchema = z.object({
  title: z.string(),
  body: z.string(),
  categoryId: z.string(),
  categoryName: z.string().optional(),
  attachmentIds: z.array(z.string()).default([]),
  proposedAttachmentIds: z.array(z.string()).optional(),
  deletedAttachmentIds: z.array(z.string()).optional(),
});

export type ForumTopicSnapshot = z.infer<typeof forumTopicSnapshotSchema>;

export function buildListingSnapshot(
  fields: {
    title: string;
    description: string;
    category: ListingCategoryValue;
    materialType?: ListingMaterialTypeValue;
    condition: 'LIKE_NEW' | 'GOOD' | 'FAIR' | null;
    courseId: string | null;
    priceMode: 'FIXED' | 'NEGOTIABLE' | 'FREE' | 'SWAP';
  },
  media: {
    imageIds: string[];
    proposedImageIds?: string[];
    deletedImageIds?: string[];
    fileIds?: string[];
    proposedFileIds?: string[];
    deletedFileIds?: string[];
  },
): ListingSnapshot {
  return {
    title: fields.title,
    description: fields.description,
    category: fields.category,
    materialType: fields.materialType ?? 'PHYSICAL',
    condition: fields.condition,
    courseId: fields.courseId,
    priceMode: fields.priceMode,
    imageIds: media.imageIds,
    ...(media.proposedImageIds !== undefined ? { proposedImageIds: media.proposedImageIds } : {}),
    ...(media.deletedImageIds !== undefined ? { deletedImageIds: media.deletedImageIds } : {}),
    fileIds: media.fileIds ?? [],
    ...(media.proposedFileIds !== undefined ? { proposedFileIds: media.proposedFileIds } : {}),
    ...(media.deletedFileIds !== undefined ? { deletedFileIds: media.deletedFileIds } : {}),
  };
}

export function buildForumTopicSnapshot(
  fields: {
    title: string;
    body: string;
    categoryId: string;
    categoryName?: string;
  },
  attachments?: {
    attachmentIds?: string[];
    proposedAttachmentIds?: string[];
    deletedAttachmentIds?: string[];
  },
): ForumTopicSnapshot {
  return {
    title: fields.title,
    body: fields.body,
    categoryId: fields.categoryId,
    ...(fields.categoryName !== undefined ? { categoryName: fields.categoryName } : {}),
    attachmentIds: attachments?.attachmentIds ?? [],
    ...(attachments?.proposedAttachmentIds !== undefined
      ? { proposedAttachmentIds: attachments.proposedAttachmentIds }
      : {}),
    ...(attachments?.deletedAttachmentIds !== undefined
      ? { deletedAttachmentIds: attachments.deletedAttachmentIds }
      : {}),
  };
}

export function parseListingSnapshot(value: unknown): ListingSnapshot | null {
  const parsed = listingSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseForumTopicSnapshot(value: unknown): ForumTopicSnapshot | null {
  const parsed = forumTopicSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
