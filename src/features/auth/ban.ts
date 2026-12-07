import type { Prisma } from '@/generated/prisma/client';

/**
 * Temporary bans (ADR-011): a user is banned while `banned` is set and either `bannedUntil` is empty
 * (permanent) or still in the future. A ban whose `bannedUntil` has passed expires on its own; no job is needed.
 * Pure module so the rule is unit-testable and shared by the auth path, SSE guard and queries.
 */
export function isBanActive(
  user: { banned: boolean; bannedUntil: Date | null },
  now: Date = new Date(),
): boolean {
  if (!user.banned) return false;
  if (user.bannedUntil === null) return true;
  return user.bannedUntil.getTime() > now.getTime();
}

/** True when the flag is still set but the ban already ran out (flags can be cleared lazily). */
export function isBanExpired(
  user: { banned: boolean; bannedUntil: Date | null },
  now: Date = new Date(),
): boolean {
  return user.banned && user.bannedUntil !== null && user.bannedUntil.getTime() <= now.getTime();
}

/** Prisma `User` filter matching users that are not (or no longer) banned. */
export function notBannedUserWhere(now: Date = new Date()): Prisma.UserWhereInput {
  return { OR: [{ banned: false }, { bannedUntil: { lte: now } }] };
}
