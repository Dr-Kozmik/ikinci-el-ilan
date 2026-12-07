import 'server-only';
import { getVerifiedIdentity, requireVerifiedIdentity } from './auth';
import { db } from './db';
import { AppError } from './errors';

type Identity = Awaited<ReturnType<typeof requireVerifiedIdentity>>;

async function actorFor(identity: Identity) {
  const profile = await db.profile.findFirst({
    where: { userId: identity.userId, universityId: identity.universityId, emailVerifiedAt: { not: null } },
    select: { displayName: true },
  });
  return profile ? { ...identity, id: identity.userId, displayName: profile.displayName } : null;
}

export async function getOptionalActor(headers?: Headers) {
  const identity = await getVerifiedIdentity(headers);
  return identity ? actorFor(identity) : null;
}

export async function getActor(headers?: Headers) {
  const actor = await actorFor(await requireVerifiedIdentity(headers));
  if (!actor) throw new AppError('PROFILE_REQUIRED', 'Önce profilini tamamla.', 403);
  return actor;
}

export const requireActor = getActor;
export type Actor = Awaited<ReturnType<typeof getActor>>;
/** `Actor['role']` is the Prisma `UserRole` enum: 'USER' | 'MODERATOR' | 'ADMIN'. */
export type ActorRole = Actor['role'];

/**
 * Role matrix (docs/AUDIT-2026-12.md section 3.3, ADR-011): ADMIN is a superset of MODERATOR,
 * MODERATOR is a superset of USER. Never compare `actor.role` to a literal in feature code; use these.
 */
export function isModerator(actor: Pick<Actor, 'role'>): boolean {
  return actor.role === 'MODERATOR' || actor.role === 'ADMIN';
}

export function isAdmin(actor: Pick<Actor, 'role'>): boolean {
  return actor.role === 'ADMIN';
}

/** Throws 403 FORBIDDEN unless the actor is MODERATOR or ADMIN. Use inside services that already hold an Actor. */
export function assertModerator(actor: Pick<Actor, 'role'>): void {
  if (!isModerator(actor)) throw new AppError('FORBIDDEN', 'Moderasyon yetkisi gerekiyor.', 403);
}

/** Throws 403 FORBIDDEN unless the actor is ADMIN. */
export function assertAdmin(actor: Pick<Actor, 'role'>): void {
  if (!isAdmin(actor)) throw new AppError('FORBIDDEN', 'Yönetici yetkisi gerekiyor.', 403);
}

/** Route/page entry point: verified campus member with MODERATOR or ADMIN role (401/403 otherwise). */
export async function requireModerator(headers?: Headers): Promise<Actor> {
  const actor = await getActor(headers);
  assertModerator(actor);
  return actor;
}

/** Route/page entry point: verified campus member with ADMIN role (401/403 otherwise). */
export async function requireAdmin(headers?: Headers): Promise<Actor> {
  const actor = await getActor(headers);
  assertAdmin(actor);
  return actor;
}
