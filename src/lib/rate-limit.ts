import 'server-only';
import { createHmac } from 'node:crypto';
import { AppError } from './errors';

/**
 * Reusable fixed-window rate limiter (docs/AUDIT-2026-12.md F-05, section 4.5).
 *
 * - Durable: the production store reuses the existing "AuthRateBucket" table (key, startedAt, count),
 *   so limits survive restarts and are shared by every web instance. One atomic upsert per hit.
 * - Keys are HMAC-SHA256(BETTER_AUTH_SECRET, purpose NUL subject): no raw user ids/emails at rest.
 * - Fixed window: the first hit opens a window of `windowSeconds`; hits beyond `limit` inside it are
 *   rejected; the next hit after the window expires opens a new one. Rejected hits are NOT counted.
 *
 * Usage in a service (write endpoint):
 *   await enforceRateLimit(RATE_LIMITS.forumTopicCreate, actor.userId);
 *
 * Pure logic is exported separately (`createRateLimiter`, `createMemoryRateLimitStore`) so it can be
 * unit-tested without a database; the database store is covered by an integration test.
 */

export type RateLimitRule = {
  /** Stable machine name, part of the key. Changing it resets existing counters. */
  readonly purpose: string;
  /** Maximum accepted hits per window. */
  readonly limit: number;
  readonly windowSeconds: number;
  /** Turkish user-facing message for the 429 response. */
  readonly message: string;
};

export type RateLimitResult = {
  allowed: boolean;
  /** Hits still available in the current window after this call (0 when rejected). */
  remaining: number;
  /** Seconds until the current window ends (>= 1). Use it for `Retry-After` when `allowed` is false. */
  retryAfterSeconds: number;
};

/** Atomically records one hit for `key` and reports the resulting window state. */
export interface RateLimitStore {
  hit(key: string, rule: Pick<RateLimitRule, 'limit' | 'windowSeconds'>, now: Date): Promise<RateLimitResult>;
}

export type RateLimiter = {
  consume(rule: RateLimitRule, subject: string): Promise<RateLimitResult>;
  enforce(rule: RateLimitRule, subject: string): Promise<RateLimitResult>;
};

/** Quotas from the audit report. D wires the marketplace ones, B the forum ones. */
export const RATE_LIMITS = {
  forumTopicCreate: { purpose: 'forum:topic', limit: 5, windowSeconds: 3600, message: 'Bu saat için konu açma sınırına ulaştın. Daha sonra tekrar dene.' },
  forumCategoryCreate: { purpose: 'forum:category', limit: 3, windowSeconds: 86_400, message: 'Bugün için kategori ekleme sınırına ulaştın (günde en fazla 3). Yarın tekrar dene.' },
  forumPostCreate: { purpose: 'forum:post', limit: 20, windowSeconds: 600, message: 'Çok hızlı yanıt veriyorsun. Biraz bekleyip tekrar dene.' },
  forumPostInterval: { purpose: 'forum:post-interval', limit: 1, windowSeconds: 5, message: 'Yanıtlar arasında birkaç saniye bekle.' },
  forumEdit: { purpose: 'forum:edit', limit: 30, windowSeconds: 3600, message: 'Çok fazla düzenleme yaptın. Daha sonra tekrar dene.' },
  forumFollow: { purpose: 'forum:follow', limit: 60, windowSeconds: 60, message: 'Çok hızlı işlem yapıyorsun. Biraz bekle.' },
  forumSearch: { purpose: 'forum:search', limit: 30, windowSeconds: 60, message: 'Çok fazla arama yaptın. Biraz bekle.' },
  forumAttachmentUpload: { purpose: 'forum:attachment-upload', limit: 30, windowSeconds: 3600, message: 'Bu saat için forum eki yükleme sınırına ulaştın.' },
  forumAttachmentDownload: { purpose: 'forum:attachment-download', limit: 60, windowSeconds: 60, message: 'Çok hızlı ek indiriyorsun. Biraz bekle.' },
  report: { purpose: 'report', limit: 10, windowSeconds: 3600, message: 'Bir süre sonra tekrar dene.' },
  message: { purpose: 'message', limit: 30, windowSeconds: 60, message: 'Çok hızlı mesaj gönderiyorsun. Biraz bekle.' },
  offer: { purpose: 'offer', limit: 10, windowSeconds: 600, message: 'Çok fazla talep gönderdin. Biraz bekle.' },
  listingCreate: { purpose: 'listing:create', limit: 10, windowSeconds: 3600, message: 'Bu saat için ilan oluşturma sınırına ulaştın.' },
  listingImage: { purpose: 'listing:image', limit: 30, windowSeconds: 3600, message: 'Bu saat için fotoğraf yükleme sınırına ulaştın.' },
  listingFileUpload: { purpose: 'listing:file-upload', limit: 30, windowSeconds: 3600, message: 'Bu saat için dosya yükleme sınırına ulaştın.' },
  listingFileDownload: { purpose: 'listing:file-download', limit: 60, windowSeconds: 60, message: 'Çok hızlı dosya indiriyorsun. Biraz bekle.' },
  listingDelete: { purpose: 'listing:delete', limit: 20, windowSeconds: 3600, message: 'Bu saat için ilan silme sınırına ulaştın.' },
  conversationClear: { purpose: 'conversation:clear', limit: 30, windowSeconds: 3600, message: 'Çok fazla sohbet sildin. Biraz bekle.' },
  favorite: { purpose: 'favorite', limit: 60, windowSeconds: 60, message: 'Çok hızlı işlem yapıyorsun. Biraz bekle.' },
  /** Signed-out browsing (ADR-012): JSON reads (explore, detail, metadata), per client IP; members are not limited here. */
  guestRead: { purpose: 'guest:read', limit: 120, windowSeconds: 60, message: 'Çok fazla istek gönderdin. Biraz bekleyip tekrar dene.' },
  /** Signed-out photo reads: a page of 20 cards loads 20 photos, so this bucket is larger than guestRead. */
  guestImage: { purpose: 'guest:image', limit: 600, windowSeconds: 60, message: 'Çok fazla istek gönderdin. Biraz bekleyip tekrar dene.' },
  profileUpdate: { purpose: 'profile:update', limit: 20, windowSeconds: 3600, message: 'Çok fazla profil güncellemesi yaptın. Daha sonra tekrar dene.' },
} as const satisfies Record<string, RateLimitRule>;

export function rateLimitKey(purpose: string, subject: string, secret = process.env.BETTER_AUTH_SECRET): string {
  if (!secret || secret.length < 32) throw new Error('BETTER_AUTH_SECRET is too short');
  return createHmac('sha256', secret).update('rl:').update(purpose).update('\0').update(subject).digest('hex');
}

function assertRule(rule: Pick<RateLimitRule, 'limit' | 'windowSeconds'>) {
  if (!Number.isInteger(rule.limit) || rule.limit < 1) throw new RangeError('Rate limit must be a positive integer.');
  if (!Number.isInteger(rule.windowSeconds) || rule.windowSeconds < 1) {
    throw new RangeError('Rate limit window must be a positive number of seconds.');
  }
}

/** Single-process store with the same semantics as the database store. Used by unit tests and local tools. */
export function createMemoryRateLimitStore(): RateLimitStore & { size(): number } {
  const buckets = new Map<string, { startedAt: number; count: number }>();
  return {
    size: () => buckets.size,
    async hit(key, rule, now) {
      assertRule(rule);
      const nowMs = now.getTime();
      const windowMs = rule.windowSeconds * 1000;
      const current = buckets.get(key);
      if (!current || current.startedAt + windowMs <= nowMs) {
        buckets.set(key, { startedAt: nowMs, count: 1 });
        return { allowed: true, remaining: rule.limit - 1, retryAfterSeconds: rule.windowSeconds };
      }
      const retryAfterSeconds = Math.max(1, Math.ceil((current.startedAt + windowMs - nowMs) / 1000));
      if (current.count >= rule.limit) return { allowed: false, remaining: 0, retryAfterSeconds };
      current.count += 1;
      return { allowed: true, remaining: rule.limit - current.count, retryAfterSeconds };
    },
  };
}

/** Production store: one atomic INSERT .. ON CONFLICT .. RETURNING on "AuthRateBucket". */
export function createDatabaseRateLimitStore(): RateLimitStore {
  return {
    async hit(key, rule) {
      assertRule(rule);
      const { db } = await import('./db');
      // The database clock decides window membership so that web instances with skewed clocks agree.
      const rows = await db.$queryRaw<{ count: number; elapsed: number }[]>`
        INSERT INTO "AuthRateBucket" AS bucket ("key", "startedAt", "count")
        VALUES (${key}, CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 1)
        ON CONFLICT ("key") DO UPDATE SET
          "startedAt" = CASE WHEN bucket."startedAt" <= EXCLUDED."startedAt" - ${rule.windowSeconds} * interval '1 second'
                            THEN EXCLUDED."startedAt" ELSE bucket."startedAt" END,
          "count" = CASE WHEN bucket."startedAt" <= EXCLUDED."startedAt" - ${rule.windowSeconds} * interval '1 second'
                        THEN 1 ELSE bucket."count" + 1 END
        WHERE bucket."count" < ${rule.limit}
           OR bucket."startedAt" <= EXCLUDED."startedAt" - ${rule.windowSeconds} * interval '1 second'
        RETURNING bucket."count" AS "count",
          EXTRACT(EPOCH FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - bucket."startedAt"))::float8 AS "elapsed"
      `;
      if (rows.length === 1) {
        const [row] = rows;
        const elapsed = Math.max(0, Math.floor(row.elapsed));
        return {
          allowed: true,
          remaining: Math.max(0, rule.limit - row.count),
          retryAfterSeconds: Math.max(1, rule.windowSeconds - elapsed),
        };
      }
      // Rejected: the conflicting row was left untouched; read how long the window still lasts.
      const [bucket] = await db.$queryRaw<{ retryAfter: number }[]>`
        SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
          "startedAt" + ${rule.windowSeconds} * interval '1 second' - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ))))::int AS "retryAfter"
        FROM "AuthRateBucket" WHERE "key" = ${key}
      `;
      return { allowed: false, remaining: 0, retryAfterSeconds: bucket?.retryAfter ?? rule.windowSeconds };
    },
  };
}

export function createRateLimiter(
  store: RateLimitStore,
  options: { now?: () => Date; secret?: string } = {},
): RateLimiter {
  const now = options.now ?? (() => new Date());
  async function consume(rule: RateLimitRule, subject: string) {
    if (!subject) throw new RangeError('Rate limit subject must not be empty.');
    return store.hit(rateLimitKey(rule.purpose, subject, options.secret ?? process.env.BETTER_AUTH_SECRET), rule, now());
  }
  async function enforce(rule: RateLimitRule, subject: string) {
    const result = await consume(rule, subject);
    if (!result.allowed) {
      const error = new AppError('RATE_LIMITED', rule.message, 429);
      // Routes may expose this as a Retry-After header.
      Object.assign(error, { retryAfterSeconds: result.retryAfterSeconds });
      throw error;
    }
    return result;
  }
  return { consume, enforce };
}

let shared: RateLimiter | undefined;
function defaultLimiter() {
  shared ??= createRateLimiter(createDatabaseRateLimitStore());
  return shared;
}

/** Records one hit; never throws for exceeding the limit. */
export function consumeRateLimit(rule: RateLimitRule, subject: string) {
  return defaultLimiter().consume(rule, subject);
}

/** Records one hit and throws `AppError('RATE_LIMITED', rule.message, 429)` when the limit is exceeded. */
export function enforceRateLimit(rule: RateLimitRule, subject: string) {
  return defaultLimiter().enforce(rule, subject);
}

/** Housekeeping: delete buckets whose window ended long ago. Safe to call from a job; not required for correctness. */
export async function pruneRateLimitBuckets(olderThanSeconds = 86_400): Promise<number> {
  const { db } = await import('./db');
  return db.$executeRaw`
    DELETE FROM "AuthRateBucket"
    WHERE "startedAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - ${olderThanSeconds} * interval '1 second'
  `;
}
