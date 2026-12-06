import 'server-only';
import { db } from '@/lib/db';
import { assertModerator, isAdmin, type Actor } from '@/lib/permissions';
import type { AdminStatsDTO } from './contracts';

/** What a MODERATOR may see: the work queue and content totals, no membership or activity statistics. */
export type ModeratorStatsDTO = Pick<
  AdminStatsDTO,
  'activeListings' | 'openReports' | 'inReviewReports' | 'forumTopics' | 'forumPosts' | 'generatedAt'
>;
export type AdminStatsViewDTO = { scope: 'admin'; stats: AdminStatsDTO } | { scope: 'moderator'; stats: ModeratorStatsDTO };

/** Real database counts for the actor's campus. An empty database yields zeros; nothing is estimated. */
export async function getAdminStats(actor: Actor): Promise<AdminStatsViewDTO> {
  assertModerator(actor);
  const university = { universityId: actor.universityId };
  const topicScope = { topic: { universityId: actor.universityId } };
  const [activeListings, openReports, inReviewReports, forumTopics, forumPosts] = await Promise.all([
    db.listing.count({ where: { ...university, status: 'ACTIVE' } }),
    db.report.count({ where: { ...university, status: 'OPEN' } }),
    db.report.count({ where: { ...university, status: 'IN_REVIEW' } }),
    db.forumTopic.count({ where: { ...university, status: { in: ['OPEN', 'LOCKED'] } } }),
    db.forumPost.count({ where: { status: 'VISIBLE', topic: { universityId: actor.universityId, status: { in: ['OPEN', 'LOCKED'] } } } }),
  ]);
  const generatedAt = new Date().toISOString();
  if (!isAdmin(actor)) {
    return { scope: 'moderator', stats: { activeListings, openReports, inReviewReports, forumTopics, forumPosts, generatedAt } };
  }
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [members, newListings, messages, offers, newTopics, newPosts, openDeletionRequests] = await Promise.all([
    db.profile.count({ where: { ...university, emailVerifiedAt: { not: null } } }),
    db.listing.count({ where: { ...university, status: { not: 'DRAFT' }, createdAt: { gte: since } } }),
    db.message.count({ where: { createdAt: { gte: since }, conversation: { listing: university } } }),
    db.offer.count({ where: { createdAt: { gte: since }, listing: university } }),
    db.forumTopic.count({ where: { ...university, createdAt: { gte: since } } }),
    db.forumPost.count({ where: { ...topicScope, createdAt: { gte: since } } }),
    db.accountDeletionRequest.count({ where: { status: 'OPEN', user: { profile: university } } }),
  ]);
  return {
    scope: 'admin',
    stats: {
      members,
      activeListings,
      last7Days: { newListings, messages, offers, forumTopics: newTopics, forumPosts: newPosts },
      openReports,
      inReviewReports,
      openDeletionRequests,
      forumTopics,
      forumPosts,
      generatedAt,
    },
  };
}
