import { z } from 'zod';

/**
 * Shared ModerationSubmission.snapshot contracts for LISTING and FORUM_TOPIC targets.
 * Pure module shared by listing service, forum service, and admin moderation queue.
 */

export const listingSnapshotSchema = z.object({
  title: z.string(),
  description: z.string(),
  category: z.enum(['BOOK']),
  condition: z.enum(['LIKE_NEW', 'GOOD', 'FAIR']),
  courseId: z.string().nullable(),
  priceMode: z.enum(['FIXED', 'NEGOTIABLE', 'FREE', 'SWAP']).default('FREE'),
  imageIds: z.array(z.string()).default([]),
  proposedImageIds: z.array(z.string()).optional(),
  deletedImageIds: z.array(z.string()).optional(),
});

export type ListingSnapshot = z.infer<typeof listingSnapshotSchema>;

export const forumTopicSnapshotSchema = z.object({
  title: z.string(),
  body: z.string(),
  categoryId: z.string(),
  categoryName: z.string().optional(),
});

export type ForumTopicSnapshot = z.infer<typeof forumTopicSnapshotSchema>;

export function buildListingSnapshot(
  fields: {
    title: string;
    description: string;
    category: 'BOOK';
    condition: 'LIKE_NEW' | 'GOOD' | 'FAIR';
    courseId: string | null;
    priceMode: 'FIXED' | 'NEGOTIABLE' | 'FREE' | 'SWAP';
  },
  images: {
    imageIds: string[];
    proposedImageIds?: string[];
    deletedImageIds?: string[];
  },
): ListingSnapshot {
  return {
    title: fields.title,
    description: fields.description,
    category: fields.category,
    condition: fields.condition,
    courseId: fields.courseId,
    priceMode: fields.priceMode,
    imageIds: images.imageIds,
    ...(images.proposedImageIds !== undefined ? { proposedImageIds: images.proposedImageIds } : {}),
    ...(images.deletedImageIds !== undefined ? { deletedImageIds: images.deletedImageIds } : {}),
  };
}

export function buildForumTopicSnapshot(fields: {
  title: string;
  body: string;
  categoryId: string;
  categoryName?: string;
}): ForumTopicSnapshot {
  return {
    title: fields.title,
    body: fields.body,
    categoryId: fields.categoryId,
    ...(fields.categoryName !== undefined ? { categoryName: fields.categoryName } : {}),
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
