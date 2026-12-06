/** Pure admin rules; no database, importable from server and client. */

const DAY_MS = 86_400_000;

/** `null` days = permanent. */
export function banExpiry(durationDays: number | null, now: Date = new Date()): Date | null {
  return durationDays === null ? null : new Date(now.getTime() + durationDays * DAY_MS);
}

/** A ban is in force when `banned` is set and it is permanent or its end lies in the future. */
export function isBanActive(
  user: { banned: boolean; bannedUntil: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (!user.banned) return false;
  if (user.bannedUntil === null) return true;
  return new Date(user.bannedUntil).getTime() > now.getTime();
}
