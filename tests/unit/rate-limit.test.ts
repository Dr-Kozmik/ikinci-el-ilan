import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import {
  RATE_LIMITS,
  createMemoryRateLimitStore,
  createRateLimiter,
  rateLimitKey,
  type RateLimitRule,
} from '@/lib/rate-limit';

const SECRET = 'unit-test-secret-unit-test-secret-0123456789';
const rule: RateLimitRule = { purpose: 'unit:test', limit: 3, windowSeconds: 60, message: 'Yavaş ol.' };

function setup() {
  let now = new Date('2026-12-06T10:00:00.000Z');
  const store = createMemoryRateLimitStore();
  const limiter = createRateLimiter(store, { now: () => now, secret: SECRET });
  return { limiter, store, advance: (seconds: number) => (now = new Date(now.getTime() + seconds * 1000)) };
}

describe('rate limiter', () => {
  it('allows hits up to the threshold and rejects the next one', async () => {
    const { limiter } = setup();
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await limiter.consume(rule, 'user-1'));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
  });

  it('reports the time until the window ends and does not count rejected hits', async () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 3; i += 1) await limiter.consume(rule, 'u');
    advance(20);
    const rejected = await limiter.consume(rule, 'u');
    expect(rejected).toMatchObject({ allowed: false, retryAfterSeconds: 40 });
    advance(39);
    expect((await limiter.consume(rule, 'u')).allowed).toBe(false);
    advance(1);
    // Window is over exactly 60 s after the first hit: the rejected calls above did not extend it.
    expect(await limiter.consume(rule, 'u')).toMatchObject({ allowed: true, remaining: 2 });
  });

  it('resets after the window and starts a fresh count', async () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 3; i += 1) await limiter.consume(rule, 'u');
    expect((await limiter.consume(rule, 'u')).allowed).toBe(false);
    advance(60);
    const fresh = [];
    for (let i = 0; i < 4; i += 1) fresh.push((await limiter.consume(rule, 'u')).allowed);
    expect(fresh).toEqual([true, true, true, false]);
  });

  it('keeps subjects and purposes independent', async () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i += 1) await limiter.consume(rule, 'a');
    expect((await limiter.consume(rule, 'a')).allowed).toBe(false);
    expect((await limiter.consume(rule, 'b')).allowed).toBe(true);
    expect((await limiter.consume({ ...rule, purpose: 'unit:other' }, 'a')).allowed).toBe(true);
  });

  it('admits exactly `limit` of many concurrent calls', async () => {
    const { limiter } = setup();
    const results = await Promise.all(Array.from({ length: 50 }, () => limiter.consume(rule, 'burst')));
    expect(results.filter((r) => r.allowed)).toHaveLength(rule.limit);
    expect(results.filter((r) => !r.allowed)).toHaveLength(50 - rule.limit);
  });

  it('supports a minimum interval rule (1 hit per 5 s)', async () => {
    const { limiter, advance } = setup();
    expect((await limiter.consume(RATE_LIMITS.forumPostInterval, 'u')).allowed).toBe(true);
    expect((await limiter.consume(RATE_LIMITS.forumPostInterval, 'u')).allowed).toBe(false);
    advance(5);
    expect((await limiter.consume(RATE_LIMITS.forumPostInterval, 'u')).allowed).toBe(true);
  });

  it('enforce throws a 429 RATE_LIMITED AppError carrying the rule message and retry hint', async () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i += 1) await limiter.enforce(rule, 'u');
    const error = await limiter.enforce(rule, 'u').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429, message: 'Yavaş ol.', retryAfterSeconds: 60 });
  });

  it('rejects invalid rules and empty subjects', async () => {
    const { limiter } = setup();
    await expect(limiter.consume({ ...rule, limit: 0 }, 'u')).rejects.toThrow(RangeError);
    await expect(limiter.consume({ ...rule, windowSeconds: 1.5 }, 'u')).rejects.toThrow(RangeError);
    await expect(limiter.consume(rule, '')).rejects.toThrow(RangeError);
  });
});

describe('rateLimitKey', () => {
  it('is a stable HMAC that separates purpose and subject and hides the raw subject', () => {
    const key = rateLimitKey('p', 'user-1', SECRET);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain('user-1');
    expect(rateLimitKey('p', 'user-1', SECRET)).toBe(key);
    expect(rateLimitKey('p', 'user-2', SECRET)).not.toBe(key);
    expect(rateLimitKey('q', 'user-1', SECRET)).not.toBe(key);
    // purpose/subject boundary cannot be shifted
    expect(rateLimitKey('ab', 'c', SECRET)).not.toBe(rateLimitKey('a', 'bc', SECRET));
    expect(rateLimitKey('p', 'user-1', `${SECRET}x`)).not.toBe(key);
  });

  it('refuses a missing or short secret', () => {
    expect(() => rateLimitKey('p', 'u', '')).toThrow(/too short/);
    expect(() => rateLimitKey('p', 'u', 'short')).toThrow(/too short/);
  });
});

describe('RATE_LIMITS', () => {
  it('matches the quotas of the audit report and has unique purposes', () => {
    expect(RATE_LIMITS.forumTopicCreate).toMatchObject({ limit: 5, windowSeconds: 3600 });
    expect(RATE_LIMITS.forumPostCreate).toMatchObject({ limit: 20, windowSeconds: 600 });
    expect(RATE_LIMITS.report).toMatchObject({ limit: 10, windowSeconds: 3600 });
    expect(RATE_LIMITS.message).toMatchObject({ limit: 30, windowSeconds: 60 });
    const purposes = Object.values(RATE_LIMITS).map((r) => r.purpose);
    expect(new Set(purposes).size).toBe(purposes.length);
  });
});
