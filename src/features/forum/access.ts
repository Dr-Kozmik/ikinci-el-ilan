import 'server-only';
import { redirect } from 'next/navigation';
import type { Prisma } from '@/generated/prisma/client';
import { getVerifiedIdentity } from '@/lib/auth';
import { db } from '@/lib/db';
import { getOptionalActor, isModerator, type Actor } from '@/lib/permissions';
import type { ForumViewer } from './policy';

/** Users `actor` has blocked. The blocked users are not affected (one-way). */
export async function blockedUserIds(userId: string): Promise<string[]> {
  const rows = await db.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } });
  return rows.map((row) => row.blockedId);
}

export async function forumViewer(actor: Pick<Actor, 'userId' | 'role'>): Promise<ForumViewer> {
  return {
    userId: actor.userId,
    moderator: isModerator(actor),
    blockedIds: new Set(await blockedUserIds(actor.userId)),
  };
}

/**
 * Topics a viewer may find in lists. Moderators see everything of their campus. Members see open and locked
 * topics, their own hidden topics (as a placeholder) and deleted topics that still have replies (as
 * "[silindi]"); topics of users they blocked are left out.
 */
export function visibleTopicWhere(actor: Pick<Actor, 'universityId' | 'userId'>, viewer: ForumViewer): Prisma.ForumTopicWhereInput {
  const base: Prisma.ForumTopicWhereInput = { universityId: actor.universityId };
  if (viewer.moderator) return base;
  const blocked = [...viewer.blockedIds];
  return {
    ...base,
    ...(blocked.length ? { authorId: { notIn: blocked } } : {}),
    OR: [
      { status: { in: ['OPEN', 'LOCKED'] } },
      { status: 'HIDDEN', authorId: actor.userId },
      { status: 'DELETED', postCount: { gt: 0 } },
    ],
  };
}

/**
 * Page entry point: a verified campus member with a profile, otherwise a redirect that returns here after
 * sign-in (same pattern as the other server pages).
 */
export async function requireForumPageActor(nextPath: string): Promise<Actor> {
  const actor = await getOptionalActor();
  if (actor) return actor;
  if (!(await getVerifiedIdentity())) redirect(`/giris?next=${encodeURIComponent(nextPath)}`);
  redirect(`/profil/olustur?next=${encodeURIComponent(nextPath)}`);
}
