import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { createNotification } from '@/features/notifications/service';
import { forumPostHref, topicExcerpt } from './contracts';

/** Followers get at most one reply notification per topic in this window. Topic owners are told about every reply. */
export const FOLLOWER_AGGREGATION_MINUTES = 10;
/** Upper bound of follower notifications per reply, to keep one request's transaction small. */
export const MAX_FOLLOWER_NOTIFICATIONS = 200;

type ReplyNotice = {
  topicId: string;
  topicTitle: string;
  topicAuthorId: string;
  postId: string;
  postBody: string;
  postAuthorId: string;
  postAuthorName: string;
};

/**
 * Notifies the topic owner (every reply, never for their own) and the followers (aggregated) inside the
 * caller's transaction. Recipients who blocked the replier are skipped: the reply is hidden from them.
 * Notifications are created in ascending user id order to keep the UserEvent counter locks deadlock free.
 */
export async function notifyReply(tx: Prisma.TransactionClient, notice: ReplyNotice, now: Date = new Date()): Promise<string[]> {
  const base = `/forum/konu/${notice.topicId}`;
  const followers = await tx.forumTopicFollow.findMany({
    where: { topicId: notice.topicId, userId: { notIn: [notice.postAuthorId, notice.topicAuthorId] } },
    select: { userId: true },
    take: MAX_FOLLOWER_NOTIFICATIONS,
    orderBy: { userId: 'asc' },
  });
  const followerIds = followers.map((row) => row.userId);

  const candidates = new Set<string>(followerIds);
  if (notice.topicAuthorId !== notice.postAuthorId) candidates.add(notice.topicAuthorId);
  if (candidates.size === 0) return [];

  const ids = [...candidates];
  const [blockers, recent] = await Promise.all([
    tx.block.findMany({ where: { blockerId: { in: ids }, blockedId: notice.postAuthorId }, select: { blockerId: true } }),
    followerIds.length
      ? tx.notification.findMany({
          where: {
            userId: { in: followerIds },
            type: 'FORUM',
            createdAt: { gt: new Date(now.getTime() - FOLLOWER_AGGREGATION_MINUTES * 60_000) },
            OR: [{ href: base }, { href: { startsWith: `${base}#` } }],
          },
          select: { userId: true },
        })
      : Promise.resolve([] as { userId: string }[]),
  ]);
  const blocked = new Set(blockers.map((row) => row.blockerId));
  const aggregated = new Set(recent.map((row) => row.userId));

  const recipients = ids
    .filter((userId) => !blocked.has(userId))
    .filter((userId) => userId === notice.topicAuthorId || !aggregated.has(userId))
    .sort();

  const body = topicExcerpt(notice.postBody, 200);
  for (const userId of recipients) {
    const owner = userId === notice.topicAuthorId;
    await createNotification(tx, {
      userId,
      type: 'FORUM',
      title: owner
        ? `${notice.postAuthorName} konunu yanıtladı`
        : `${notice.postAuthorName}, takip ettiğin konuya yanıt yazdı`,
      body: `${topicExcerpt(notice.topicTitle, 60)}: ${body}`,
      href: forumPostHref(notice.topicId, notice.postId),
    });
  }
  return recipients;
}

/** SYSTEM notification to the author of moderated content. `reason` is the moderator's stated reason. */
export async function notifyModeration(
  tx: Prisma.TransactionClient,
  input: { userId: string; actorId: string; headline: string; reason: string; href: string },
): Promise<void> {
  if (input.userId === input.actorId) return;
  await createNotification(tx, {
    userId: input.userId,
    type: 'SYSTEM',
    title: input.headline,
    body: topicExcerpt(`Gerekçe: ${input.reason}`, 250),
    href: input.href,
  });
}
