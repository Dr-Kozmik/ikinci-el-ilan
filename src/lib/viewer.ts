import 'server-only';
import { db } from './db';
import { getOptionalActor, type Actor } from './permissions';

/**
 * Read-only visitor (ADR-012, guest browsing). A guest sees the public part of the single pilot campus:
 * ACTIVE/RESERVED/SOLD-visible listings and OPEN/LOCKED forum topics, never anything personal or private.
 * Guests can NEVER write: every mutation still goes through `requireActor`/`getActor` (401/403).
 *
 * `userId` is `null` on purpose: a guest must not match any `sellerId`/`authorId`/`blockerId` filter.
 */
export type GuestViewer = {
  guest: true;
  universityId: string;
  userId: null;
  role: 'GUEST';
};

/** A signed-in member with a completed profile (the existing `Actor`) or a read-only guest. */
export type Viewer = (Actor & { guest?: false }) | GuestViewer;

export function isGuest(viewer: Viewer): viewer is GuestViewer {
  return 'guest' in viewer && viewer.guest === true;
}

/**
 * Campus guests browse: `DEFAULT_CAMPUS_SLUG` when set, otherwise the first campus by slug
 * (the pilot has exactly one; multiple campus activation is deferred). Null when none is configured.
 */
export async function getDefaultCampusId(): Promise<string | null> {
  const slug = process.env.DEFAULT_CAMPUS_SLUG?.trim();
  const campus = slug
    ? await db.university.findUnique({ where: { slug }, select: { id: true } })
    : await db.university.findFirst({ orderBy: { slug: 'asc' }, select: { id: true } });
  return campus?.id ?? null;
}

/**
 * Entry point for READ paths. Returns the member `Actor` when the visitor is signed in with a profile,
 * otherwise a `GuestViewer` of the default campus (also for signed-in users who have no profile yet).
 * Returns null only when no campus exists at all (callers answer 404).
 */
export async function getOptionalViewer(headers?: Headers): Promise<Viewer | null> {
  const actor = await getOptionalActor(headers);
  if (actor) return actor;
  const universityId = await getDefaultCampusId();
  return universityId ? { guest: true, universityId, userId: null, role: 'GUEST' } : null;
}
