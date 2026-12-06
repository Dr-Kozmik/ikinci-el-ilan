import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RateLimitRule } from '@/lib/rate-limit';
import { createTestDb } from '../helpers/factories';

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
// src/lib/db.ts reads DATABASE_URL when first imported; never let this test touch a development database.
process.env.DATABASE_URL = url;
process.env.BETTER_AUTH_SECRET ??= 'integration-test-secret-integration-test-secret';
if (process.env.BETTER_AUTH_SECRET.length < 32) process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';

const db = createTestDb();
const run = randomUUID();
const rule = (purpose: string, limit: number, windowSeconds: number): RateLimitRule => ({
  purpose: `it:${run}:${purpose}`,
  limit,
  windowSeconds,
  message: 'Limit aşıldı.',
});
const used: string[] = [];
let lib: typeof import('@/lib/rate-limit');

beforeAll(async () => {
  lib = await import('@/lib/rate-limit');
});

afterAll(async () => {
  try {
    if (used.length) await db.authRateBucket.deleteMany({ where: { key: { in: used } } });
  } finally {
    await db.$disconnect();
  }
});

function track(r: RateLimitRule, subject: string) {
  used.push(lib.rateLimitKey(r.purpose, subject));
}

describe('database rate limit store', () => {
  it('counts up to the limit then rejects with a retry hint inside the window', async () => {
    const r = rule('seq', 3, 60);
    track(r, 'u1');
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await lib.consumeRateLimit(r, 'u1'));
    expect(results.map((x) => x.allowed)).toEqual([true, true, true, false]);
    expect(results.map((x) => x.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3].retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(results[3].retryAfterSeconds).toBeLessThanOrEqual(60);
    await expect(lib.enforceRateLimit(r, 'u1')).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429, message: 'Limit aşıldı.' });
  });

  it('admits exactly `limit` of many concurrent calls (atomic upsert)', async () => {
    const r = rule('burst', 5, 60);
    track(r, 'burst');
    const results = await Promise.all(Array.from({ length: 30 }, () => lib.consumeRateLimit(r, 'burst')));
    expect(results.filter((x) => x.allowed)).toHaveLength(5);
    const row = await db.authRateBucket.findUniqueOrThrow({ where: { key: lib.rateLimitKey(r.purpose, 'burst') } });
    expect(row.count).toBe(5);
  });

  it('starts a new window once the old one expires', async () => {
    const r = rule('window', 2, 1);
    track(r, 'w');
    expect((await lib.consumeRateLimit(r, 'w')).allowed).toBe(true);
    expect((await lib.consumeRateLimit(r, 'w')).allowed).toBe(true);
    expect((await lib.consumeRateLimit(r, 'w')).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await lib.consumeRateLimit(r, 'w')).toMatchObject({ allowed: true, remaining: 1 });
  });

  it('isolates subjects and stores only HMAC keys', async () => {
    const r = rule('iso', 1, 60);
    track(r, 'a');
    track(r, 'b');
    expect((await lib.consumeRateLimit(r, 'a')).allowed).toBe(true);
    expect((await lib.consumeRateLimit(r, 'a')).allowed).toBe(false);
    expect((await lib.consumeRateLimit(r, 'b')).allowed).toBe(true);
    const keys = await db.authRateBucket.findMany({ where: { key: { in: used } }, select: { key: true } });
    for (const { key } of keys) expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it('prunes only buckets whose window ended long ago', async () => {
    const r = rule('prune', 1, 60);
    track(r, 'p');
    await lib.consumeRateLimit(r, 'p');
    expect(await lib.pruneRateLimitBuckets(3600)).toBeGreaterThanOrEqual(0);
    expect(await db.authRateBucket.count({ where: { key: lib.rateLimitKey(r.purpose, 'p') } })).toBe(1);
  });
});
