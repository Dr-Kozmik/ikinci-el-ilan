import 'server-only';
import { db } from '@/lib/db';
import { assertModerator, isAdmin, type Actor } from '@/lib/permissions';
import type { AdminStatsDTO } from './contracts';

/** What a MODERATOR may see: the work queue and content totals, no membership or activity statistics. */
export type ModeratorStatsDTO = Pick<
  AdminStatsDTO,
  | 'activeListings'
  | 'pendingListings'
  | 'pendingTopics'
  | 'last30Days'
  | 'openReports'
  | 'inReviewReports'
  | 'openReportsByTarget'
  | 'forumTopics'
  | 'forumPosts'
  | 'generatedAt'
>;
export type AdminStatsViewDTO = { scope: 'admin'; stats: AdminStatsDTO } | { scope: 'moderator'; stats: ModeratorStatsDTO };

/** Real database counts for the actor's campus. An empty database yields zeros; nothing is estimated. */
export async function getAdminStats(actor: Actor): Promise<AdminStatsViewDTO> {
  assertModerator(actor);
  const university = { universityId: actor.universityId };
  const topicScope = { topic: { universityId: actor.universityId } };
  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const openReportScope = { ...university, status: { in: ['OPEN', 'IN_REVIEW'] as ('OPEN' | 'IN_REVIEW')[] } };

  const [
    activeListings,
    pendingListings,
    pendingTopics,
    approved30d,
    rejected30d,
    openReports,
    inReviewReports,
    openListingReports,
    openTopicReports,
    openPostReports,
    openConversationReports,
    openUserReports,
    forumTopics,
    forumPosts,
  ] = await Promise.all([
    db.listing.count({ where: { ...university, status: 'ACTIVE', moderationStatus: 'APPROVED' } }),
    db.moderationSubmission.count({ where: { ...university, target: 'LISTING', decision: 'PENDING' } }),
    db.moderationSubmission.count({ where: { ...university, target: 'FORUM_TOPIC', decision: 'PENDING' } }),
    db.moderationSubmission.count({ where: { ...university, decision: 'APPROVED', decidedAt: { gte: since30d } } }),
    db.moderationSubmission.count({ where: { ...university, decision: 'REJECTED', decidedAt: { gte: since30d } } }),
    db.report.count({ where: { ...university, status: 'OPEN' } }),
    db.report.count({ where: { ...university, status: 'IN_REVIEW' } }),
    db.report.count({ where: { ...openReportScope, listingId: { not: null } } }),
    db.report.count({ where: { ...openReportScope, topicId: { not: null } } }),
    db.report.count({ where: { ...openReportScope, postId: { not: null } } }),
    db.report.count({ where: { ...openReportScope, conversationId: { not: null } } }),
    db.report.count({ where: { ...openReportScope, targetUserId: { not: null } } }),
    db.forumTopic.count({ where: { ...university, moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } } }),
    db.forumPost.count({
      where: {
        status: 'VISIBLE',
        topic: { universityId: actor.universityId, moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } },
      },
    }),
  ]);
  const generatedAt = new Date().toISOString();
  const last30Days = { approved: approved30d, rejected: rejected30d };
  const openReportsByTarget = {
    listing: openListingReports,
    forumTopic: openTopicReports,
    forumPost: openPostReports,
    conversation: openConversationReports,
    user: openUserReports,
  };
  if (!isAdmin(actor)) {
    return {
      scope: 'moderator',
      stats: {
        activeListings,
        pendingListings,
        pendingTopics,
        last30Days,
        openReports,
        inReviewReports,
        openReportsByTarget,
        forumTopics,
        forumPosts,
        generatedAt,
      },
    };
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
      pendingListings,
      pendingTopics,
      last7Days: { newListings, messages, offers, forumTopics: newTopics, forumPosts: newPosts },
      last30Days,
      openReports,
      inReviewReports,
      openReportsByTarget,
      openDeletionRequests,
      forumTopics,
      forumPosts,
      generatedAt,
    },
  };
}
