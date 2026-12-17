import 'server-only';
import { z } from 'zod';
import { db } from '@/lib/db';
import { assertModerator, type Actor } from '@/lib/permissions';
import type { AdminPersonDTO } from './contracts';
import {
  REMOVE_CONTENT_TARGETS,
  type ModerationTargetValue,
  type RemoveContentTargetValue,
} from './moderation-contracts';

const listRemovedQuerySchema = z.strictObject({
  target: z.enum(REMOVE_CONTENT_TARGETS).optional(),
  q: z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(80))
    .optional()
    .transform((value) => value || undefined),
  limit: z.number().int().min(1).max(100).default(50),
});

export type RemovedContentItemDTO = {
  id: string;
  target: RemoveContentTargetValue;
  title: string;
  excerpt: string | null;
  parentTopicId: string | null;
  author: AdminPersonDTO;
  reason: string | null;
  removedBy: AdminPersonDTO | null;
  removedAt: string;
};

export type RemovedContentListDTO = {
  items: RemovedContentItemDTO[];
};

const personSelect = {
  select: { id: true, name: true, profile: { select: { displayName: true } } },
} as const;

function personOf(user: { id: string; name: string; profile: { displayName: string } | null }): AdminPersonDTO {
  return {
    id: user.id,
    displayName: user.profile?.displayName ?? user.name,
  };
}

function makeExcerpt(text: string, maxLength = 180): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean;
}

const REMOVAL_AUDIT_ACTIONS = [
  'REMOVE_LISTING',
  'HIDE_LISTING',
  'REMOVE_TOPIC',
  'HIDE_TOPIC',
  'REMOVE_POST',
  'HIDE_POST',
] as const;

/**
 * Lists removed/hidden listings, forum topics, and forum posts for the moderator's campus.
 * Joins latest removal/hide audit rows so forum posts and legacy hidden items show actor & reason.
 */
export async function listRemovedContent(
  actor: Actor,
  rawInput: { target?: string; q?: string; limit?: number },
): Promise<RemovedContentListDTO> {
  assertModerator(actor);
  const { target, q, limit } = listRemovedQuerySchema.parse(rawInput ?? {});
  const universityId = actor.universityId;

  const includeListings = !target || target === 'LISTING';
  const includeTopics = !target || target === 'FORUM_TOPIC';
  const includePosts = !target || target === 'FORUM_POST';

  const [listings, topics, posts] = await Promise.all([
    includeListings
      ? db.listing.findMany({
          where: {
            universityId,
            OR: [{ moderationStatus: 'REMOVED' }, { status: 'HIDDEN' }],
            ...(q
              ? {
                  AND: [
                    {
                      OR: [
                        { title: { contains: q, mode: 'insensitive' } },
                        { description: { contains: q, mode: 'insensitive' } },
                        { seller: { email: { contains: q, mode: 'insensitive' } } },
                        { seller: { profile: { is: { displayName: { contains: q, mode: 'insensitive' } } } } },
                      ],
                    },
                  ],
                }
              : {}),
          },
          orderBy: [{ moderatedAt: 'desc' }, { updatedAt: 'desc' }],
          take: limit,
          select: {
            id: true,
            title: true,
            removalReason: true,
            moderatedAt: true,
            updatedAt: true,
            seller: personSelect,
            moderatedBy: personSelect,
          },
        })
      : Promise.resolve([]),
    includeTopics
      ? db.forumTopic.findMany({
          where: {
            universityId,
            OR: [{ moderationStatus: 'REMOVED' }, { status: 'HIDDEN' }],
            ...(q
              ? {
                  AND: [
                    {
                      OR: [
                        { title: { contains: q, mode: 'insensitive' } },
                        { body: { contains: q, mode: 'insensitive' } },
                        { author: { email: { contains: q, mode: 'insensitive' } } },
                        { author: { profile: { is: { displayName: { contains: q, mode: 'insensitive' } } } } },
                      ],
                    },
                  ],
                }
              : {}),
          },
          orderBy: [{ moderatedAt: 'desc' }, { updatedAt: 'desc' }],
          take: limit,
          select: {
            id: true,
            title: true,
            removalReason: true,
            moderatedAt: true,
            updatedAt: true,
            author: personSelect,
            moderatedBy: personSelect,
          },
        })
      : Promise.resolve([]),
    includePosts
      ? db.forumPost.findMany({
          where: {
            status: 'HIDDEN',
            topic: { universityId },
            ...(q
              ? {
                  OR: [
                    { body: { contains: q, mode: 'insensitive' } },
                    { topic: { title: { contains: q, mode: 'insensitive' } } },
                    { author: { email: { contains: q, mode: 'insensitive' } } },
                    { author: { profile: { is: { displayName: { contains: q, mode: 'insensitive' } } } } },
                  ],
                }
              : {}),
          },
          orderBy: [{ createdAt: 'desc' }],
          take: limit,
          select: {
            id: true,
            body: true,
            topicId: true,
            createdAt: true,
            topic: { select: { title: true } },
            author: personSelect,
          },
        })
      : Promise.resolve([]),
  ]);

  const targetIds = [...listings.map((l) => l.id), ...topics.map((t) => t.id), ...posts.map((p) => p.id)];

  const auditMap = new Map<
    string,
    { reason: string | null; actor: AdminPersonDTO | null; createdAt: Date }
  >();

  if (targetIds.length > 0) {
    const audits = await db.auditLog.findMany({
      where: {
        universityId,
        targetId: { in: targetIds },
        action: { in: [...REMOVAL_AUDIT_ACTIONS] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        targetType: true,
        targetId: true,
        reason: true,
        createdAt: true,
        actor: personSelect,
      },
    });
    for (const entry of audits) {
      const key = `${entry.targetType}:${entry.targetId}`;
      if (!auditMap.has(key)) {
        auditMap.set(key, {
          reason: entry.reason,
          actor: entry.actor ? personOf(entry.actor) : null,
          createdAt: entry.createdAt,
        });
      }
    }
  }

  const items: RemovedContentItemDTO[] = [
    ...listings.map((listing): RemovedContentItemDTO => {
      const audit = auditMap.get(`LISTING:${listing.id}`);
      const removedAt = listing.moderatedAt ?? audit?.createdAt ?? listing.updatedAt;
      return {
        id: listing.id,
        target: 'LISTING',
        title: listing.title,
        excerpt: null,
        parentTopicId: null,
        author: personOf(listing.seller),
        reason: listing.removalReason ?? audit?.reason ?? null,
        removedBy: listing.moderatedBy ? personOf(listing.moderatedBy) : (audit?.actor ?? null),
        removedAt: removedAt.toISOString(),
      };
    }),
    ...topics.map((topic): RemovedContentItemDTO => {
      const audit = auditMap.get(`FORUM_TOPIC:${topic.id}`);
      const removedAt = topic.moderatedAt ?? audit?.createdAt ?? topic.updatedAt;
      return {
        id: topic.id,
        target: 'FORUM_TOPIC',
        title: topic.title,
        excerpt: null,
        parentTopicId: null,
        author: personOf(topic.author),
        reason: topic.removalReason ?? audit?.reason ?? null,
        removedBy: topic.moderatedBy ? personOf(topic.moderatedBy) : (audit?.actor ?? null),
        removedAt: removedAt.toISOString(),
      };
    }),
    ...posts.map((post): RemovedContentItemDTO => {
      const audit = auditMap.get(`FORUM_POST:${post.id}`);
      const removedAt = audit?.createdAt ?? post.createdAt;
      return {
        id: post.id,
        target: 'FORUM_POST',
        title: `Konu: ${post.topic.title}`,
        excerpt: makeExcerpt(post.body),
        parentTopicId: post.topicId,
        author: personOf(post.author),
        reason: audit?.reason ?? null,
        removedBy: audit?.actor ?? null,
        removedAt: removedAt.toISOString(),
      };
    }),
  ];

  items.sort((a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime());
  return { items: items.slice(0, limit) };
}

/**
 * Batch-checks which LISTING / FORUM_TOPIC targets are currently live (APPROVED and not HIDDEN/DELETED)
 * so the /yonetim/onaylanan page only shows the "Yayından kaldır" action for live content.
 */
export async function getLiveModerationTargetKeys(
  actor: Actor,
  targets: { target: ModerationTargetValue; targetId: string }[],
): Promise<Set<string>> {
  assertModerator(actor);
  const listingIds = [...new Set(targets.filter((t) => t.target === 'LISTING' && t.targetId).map((t) => t.targetId))];
  const topicIds = [...new Set(targets.filter((t) => t.target === 'FORUM_TOPIC' && t.targetId).map((t) => t.targetId))];

  const [liveListings, liveTopics] = await Promise.all([
    listingIds.length > 0
      ? db.listing.findMany({
          where: {
            universityId: actor.universityId,
            id: { in: listingIds },
            moderationStatus: 'APPROVED',
            status: { notIn: ['HIDDEN', 'DRAFT', 'DELETED'] },
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    topicIds.length > 0
      ? db.forumTopic.findMany({
          where: {
            universityId: actor.universityId,
            id: { in: topicIds },
            moderationStatus: 'APPROVED',
            status: { in: ['OPEN', 'LOCKED'] },
          },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const live = new Set<string>();
  for (const row of liveListings) live.add(`LISTING:${row.id}`);
  for (const row of liveTopics) live.add(`FORUM_TOPIC:${row.id}`);
  return live;
}
