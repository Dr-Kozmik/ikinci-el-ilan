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
