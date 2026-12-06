import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '@/lib/permissions';
import { createFactories, createTestDb } from '../helpers/factories';

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = url;
if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
  process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';
}

const db = createTestDb();
const f = createFactories(db);
let universityId: string;
let lib: typeof import('@/lib/rate-limit');
const actors: Actor[] = [];

async function member(): Promise<Actor> {
  const user = await f.user({ universityId, displayName: 'Kota Testi' });
  const actor = { id: user.id, userId: user.id, universityId, role: 'USER', displayName: 'Kota Testi' } as Actor;
  actors.push(actor);
  return actor;
}

/** Calls `fn` `limit` times (must not be rate limited), then once more (must be 429 RATE_LIMITED). */
async function expectQuota(limit: number, fn: () => Promise<unknown>) {
  for (let i = 0; i < limit; i += 1) {
    const error = await fn().then(() => null, (e: unknown) => e);
    expect(error, `call ${i + 1} of ${limit} must not be rate limited`).not.toMatchObject({ code: 'RATE_LIMITED' });
  }
  await expect(fn()).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
}

beforeAll(async () => {
  lib = await import('@/lib/rate-limit');
  universityId = (await f.university()).id;
});

afterAll(async () => {
  // Counters are keyed by HMAC(user id); remove those of this run.
  const keys = actors.flatMap((a) => Object.values(lib.RATE_LIMITS).map((rule) => lib.rateLimitKey(rule.purpose, a.userId)));
  await db.authRateBucket.deleteMany({ where: { key: { in: keys } } });
  await f.cleanup();
  await db.$disconnect();
});

describe('F-05 write endpoint quotas (429)', () => {
  it('messages: 30 per minute', async () => {
    const { sendMessage } = await import('@/features/conversations/service');
    const actor = await member();
    await expectQuota(lib.RATE_LIMITS.message.limit, () =>
      sendMessage(actor, 'missing-conversation', { body: 'merhaba', clientMessageId: randomUUID() }));
  });

  it('offers and counter offers share 10 per 10 minutes', async () => {
    const { createOffer } = await import('@/features/offers/service');
    const actor = await member();
    await expectQuota(lib.RATE_LIMITS.offer.limit, () =>
      createOffer(actor, 'missing-conversation', { amountKurus: 1000, clientOfferId: randomUUID() }));
  });

  it('listing creation: 10 per hour', async () => {
    const { createListing } = await import('@/features/listings/service');
    const actor = await member();
    await expectQuota(lib.RATE_LIMITS.listingCreate.limit, () => createListing(actor, {}));
  });

  it('photo upload: 30 per hour, checked before any image work', async () => {
    const { uploadListingImage } = await import('@/features/listings/images');
    const actor = await member();
    await expectQuota(lib.RATE_LIMITS.listingImage.limit, () =>
      uploadListingImage(actor, 'missing-listing', new Blob([new Uint8Array(4)])));
  });

  it('favorites: 60 per minute', async () => {
    const { setFavorite } = await import('@/features/favorites/service');
    const actor = await member();
    await expectQuota(lib.RATE_LIMITS.favorite.limit, () => setFavorite(actor, 'missing-listing', false));
  });

  it('quotas are per user: another member is unaffected', async () => {
    const { setFavorite } = await import('@/features/favorites/service');
    const fresh = await member();
    await expect(setFavorite(fresh, 'missing-listing', false)).resolves.toEqual({ isFavorite: false });
  });

  it('429 responses carry Retry-After', async () => {
    const { errorResponse } = await import('@/lib/errors');
    const actor = await member();
    const rule = { ...lib.RATE_LIMITS.favorite, purpose: `it:${randomUUID()}`, limit: 1 };
    await lib.enforceRateLimit(rule, actor.userId);
    const error = await lib.enforceRateLimit(rule, actor.userId).catch((e: unknown) => e);
    const response = errorResponse(error);
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    await db.authRateBucket.deleteMany({ where: { key: lib.rateLimitKey(rule.purpose, actor.userId) } });
  });
});
