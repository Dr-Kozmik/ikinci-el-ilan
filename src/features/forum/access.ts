import 'server-only';
import { redirect } from 'next/navigation';
import { AppError } from '@/lib/errors';
import type { Prisma } from '@/generated/prisma/client';
import { getVerifiedIdentity } from '@/lib/auth';
import { clientRateIdentity } from '@/features/auth/limits';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { db } from '@/lib/db';
import { getOptionalActor, isModerator, type Actor } from '@/lib/permissions';
import { getOptionalViewer, isGuest, type Viewer } from '@/lib/viewer';
import type { ForumViewer } from './policy';

/** Users `actor` has blocked. The blocked users are not affected (one-way). */
export async function blockedUserIds(userId: string): Promise<string[]> {
  const rows = await db.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } });
  return rows.map((row) => row.blockedId);
}

/** Read-side viewer: guests have no blocks, no ownership and no moderation rights (no database access needed). */
export async function forumViewer(actor: Pick<Actor, 'userId' | 'role'> | Viewer): Promise<ForumViewer> {
  if (isGuest(actor as Viewer)) return { userId: null, guest: true, moderator: false, blockedIds: new Set() };
  const member = actor as Pick<Actor, 'userId' | 'role'>;
  return {
    userId: member.userId,
    moderator: isModerator(member),
    blockedIds: new Set(await blockedUserIds(member.userId)),
  };
}

/**
 * Single-source predicate for publicly visible forum topics (docs/specs/MODERATION_APPROVAL.md §2).
 * Only APPROVED topics in OPEN or LOCKED status appear publicly or in category counts.
 */
export function publicForumTopicWhere(universityId: string): Prisma.ForumTopicWhereInput {
  return {
    universityId,
    moderationStatus: 'APPROVED',
    status: { in: ['OPEN', 'LOCKED'] },
  };
}

/**
 * Topics a viewer may find in public forum lists (docs/specs/MODERATION_APPROVAL.md §2).
 * PENDING/REJECTED/DRAFT topics never appear in public forum lists (not even to the author or
 * moderators — moderators review pending content in the admin queue).
 */
export function visibleTopicWhere(actor: Pick<Viewer, 'universityId' | 'userId'>, viewer: ForumViewer): Prisma.ForumTopicWhereInput {
  const base: Prisma.ForumTopicWhereInput = { universityId: actor.universityId };
  if (viewer.moderator) {
    return { ...base, moderationStatus: { in: ['APPROVED', 'REMOVED'] } };
  }
  // Guests: only the default campus' approved open/locked topics and approved deleted topics that still have replies ("[silindi]").
  if (viewer.guest || actor.userId === null) {
    return {
      ...base,
      OR: [
        { moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } },
        { moderationStatus: 'APPROVED', status: 'DELETED', postCount: { gt: 0 } },
      ],
    };
  }
  const blocked = [...viewer.blockedIds];
  return {
    ...base,
    ...(blocked.length ? { authorId: { notIn: blocked } } : {}),
    OR: [
      { moderationStatus: 'APPROVED', status: { in: ['OPEN', 'LOCKED'] } },
      { status: 'HIDDEN', authorId: actor.userId },
      { moderationStatus: 'APPROVED', status: 'DELETED', postCount: { gt: 0 } },
    ],
  };
}

/**
 * Page entry point: a verified campus member with a profile. `null` = signed out (the page renders the in-page
 * login card, ADR-012); a signed-in account without a profile is redirected to onboarding and returns here.
 */
export async function requireForumPageActor(nextPath: string): Promise<Actor | null> {
  const actor = await getOptionalActor();
  if (actor) return actor;
  if (!(await getVerifiedIdentity())) return null;
  redirect(`/profil/olustur?next=${encodeURIComponent(nextPath)}`);
}

/**
 * Anonymous read throttle (ADR-012): one bucket per client IP (`AUTH_TRUSTED_IP_HEADER`; without it all guests share
 * one conservative bucket). Members are not charged. Throws `RATE_LIMITED` (429).
 */
export async function enforceGuestRead(viewer: Viewer, requestHeaders: Headers): Promise<void> {
  if (!isGuest(viewer)) return;
  await enforceRateLimit(RATE_LIMITS.guestRead, clientRateIdentity(requestHeaders));
}

/** API entry for forum GET handlers: member or guest viewer (404 when no campus exists) plus the guest throttle. */
export async function requireForumViewer(requestHeaders: Headers): Promise<Viewer> {
  const viewer = await getOptionalViewer(requestHeaders);
  if (!viewer) throw new AppError('NOT_FOUND', 'Forum bulunamadı.', 404);
  await enforceGuestRead(viewer, requestHeaders);
  return viewer;
}
