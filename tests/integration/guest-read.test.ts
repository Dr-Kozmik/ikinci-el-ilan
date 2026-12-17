import { randomUUID } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';

// Route handlers call requireActor() without headers, which reads the request via next/headers. No cookies = guest.
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = integrationUrl;
if ((process.env.BETTER_AUTH_SECRET ?? '').length < 32) {
  process.env.BETTER_AUTH_SECRET = 'integration-test-secret-integration-test-secret';
}
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.AUTH_TRUSTED_IP_HEADER = 'x-test-client-ip';

const { db } = await import('@/lib/db');
const { searchListings } = await import('@/features/search/service');
const { getListing, getListingMetadata } = await import('@/features/listings/service');
const { listingVisibleTo } = await import('@/features/listings/access');
const { getListingImage } = await import('@/features/listings/images');
const { getDefaultCampusId, getOptionalViewer } = await import('@/lib/viewer');
const { RATE_LIMITS } = await import('@/lib/rate-limit');

const run = randomUUID().slice(0, 8);
const slugA = `g1-a-${run}`;
const slugB = `g1-b-${run}`;
let campusA: string;
let campusB: string;
let guest: GuestViewer;
let member: Actor;
let owner: Actor;
const userIds: string[] = [];
const ids: Record<string, string> = {};

async function makeUser(campusId: string, name: string): Promise<Actor> {
  const user = await db.user.create({
    data: {
      name,
      email: `${run}-${name}@example.invalid`,
      emailVerified: true,
      profile: { create: { universityId: campusId, displayName: name, emailVerifiedAt: new Date() } },
    },
    select: { id: true, role: true },
  });
  userIds.push(user.id);
  return { id: user.id, userId: user.id, universityId: campusId, role: user.role, displayName: name } as Actor;
}

function listing(
  universityId: string,
  sellerId: string,
  title: string,
  status: 'DRAFT' | 'ACTIVE' | 'RESERVED' | 'SOLD' | 'ARCHIVED' | 'HIDDEN',
  moderationStatus: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED' =
    status === 'DRAFT' ? 'DRAFT' : status === 'HIDDEN' ? 'REMOVED' : 'APPROVED',
) {
  const now = new Date();
  return db.listing.create({
    data: {
      universityId, sellerId, title, description: `${title} açıklaması`, condition: 'GOOD',
      priceMode: 'SWAP', priceKurus: 0, status,
      moderationStatus,
      publishedAt: moderationStatus === 'APPROVED' ? now : null,
      submittedAt: moderationStatus === 'DRAFT' ? null : now,
      images: { create: { storageKey: `listings/${run}-${title}.webp`, order: 0, mimeType: 'image/webp', sizeBytes: 10, moderationStatus: 'APPROVED' } },
    },
    select: { id: true, images: { select: { id: true } } },
  });
}

beforeAll(async () => {
  campusA = (await db.university.create({ data: { slug: slugA, name: 'Kampüs A' } })).id;
  campusB = (await db.university.create({ data: { slug: slugB, name: 'Kampüs B' } })).id;
  process.env.DEFAULT_CAMPUS_SLUG = slugA;
  owner = await makeUser(campusA, 'Satıcı');
  member = await makeUser(campusA, 'Alıcı');
  const foreign = await makeUser(campusB, 'Yabancı');
  await db.department.create({ data: { universityId: campusA, code: 'A1', name: 'Bölüm A' } });
  await db.department.create({ data: { universityId: campusB, code: 'B1', name: 'Bölüm B' } });
  for (const status of ['DRAFT', 'ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN'] as const) {
    const row = await listing(campusA, owner.userId, `a-${status}`, status);
    ids[status] = row.id;
    ids[`img-${status}`] = row.images[0].id;
  }
  for (const moderationStatus of ['PENDING', 'REJECTED'] as const) {
    const row = await listing(campusA, owner.userId, `a-${moderationStatus}`, 'ACTIVE', moderationStatus);
    ids[moderationStatus] = row.id;
    ids[`img-${moderationStatus}`] = row.images[0].id;
  }
  const other = await listing(campusB, foreign.userId, 'b-ACTIVE', 'ACTIVE');
  ids.OTHER = other.id;
  ids['img-OTHER'] = other.images[0].id;
  guest = { guest: true, universityId: campusA, userId: null, role: 'GUEST' };
});

afterAll(async () => {
  try {
    for (const universityId of [campusA, campusB]) {
      if (!universityId) continue;
      await db.moderationSubmission.deleteMany({ where: { universityId } });
      await db.listing.deleteMany({ where: { universityId } });
      await db.department.deleteMany({ where: { universityId } });
    }
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.university.deleteMany({ where: { id: { in: [campusA, campusB] } } });
  } finally {
    await db.$disconnect();
  }
});

describe('guest viewer resolution', () => {
  it('uses DEFAULT_CAMPUS_SLUG and answers with a guest when there is no session', async () => {
    expect(await getDefaultCampusId()).toBe(campusA);
    expect(await getOptionalViewer(new Headers())).toEqual(guest);
  });
});

describe('searchListings as a guest', () => {
  it('returns only APPROVED ACTIVE and RESERVED listings of the default campus', async () => {
    const page = await searchListings(guest, { limit: 50 });
    expect(page.items.map((item) => item.id).sort()).toEqual([ids.ACTIVE, ids.RESERVED].sort());
  });

  it('never carries viewer state, seller identifiers, or private moderation fields', async () => {
    const page = await searchListings(guest, { limit: 50 });
    const [card] = page.items;
    expect(Object.keys(JSON.parse(JSON.stringify(card))).sort()).toEqual(
      ['category', 'condition', 'id', 'imageUrl', 'materialType', 'priceMode', 'publishedAt', 'sellerName', 'status', 'title'].sort(),
    );
    expect(card.sellerName).toBe('Satıcı');
    const json = JSON.stringify(page);
    for (const secret of [
      owner.userId,
      'example.invalid',
      'isFavorite',
      'sellerId',
      'profileId',
      'moderationStatus',
      'rejectionReason',
      'removalReason',
      'pendingEdit',
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it('guest and member see the same listings; the member payload is unchanged (isFavorite present)', async () => {
    const guestPage = await searchListings(guest, { limit: 50 });
    const memberPage = await searchListings(member, { limit: 50 });
    expect(memberPage.items.map((item) => item.id)).toEqual(guestPage.items.map((item) => item.id));
    expect(memberPage.items[0].isFavorite).toBe(false);
    expect({ ...memberPage.items[0], isFavorite: undefined }).toEqual({ ...guestPage.items[0], isFavorite: undefined });
  });

  it('applies the text filter and campus isolation for guests', async () => {
    expect((await searchListings(guest, { q: 'b-ACTIVE' })).items).toHaveLength(0);
    expect((await searchListings(guest, { q: 'a-ACTIVE' })).items.map((item) => item.id)).toEqual([ids.ACTIVE]);
  });
});

describe('getListing as a guest', () => {
  it('reads APPROVED ACTIVE, RESERVED, and SOLD listings with a minimal DTO', async () => {
    const dto = await getListing(guest, ids.ACTIVE);
    expect(dto).toMatchObject({ id: ids.ACTIVE, title: 'a-ACTIVE', status: 'ACTIVE', sellerName: 'Satıcı' });
    for (const key of [
      'isOwner',
      'isFavorite',
      'canMessage',
      'hasAcceptedOffer',
      'sellerId',
      'acceptedOfferId',
      'moderationStatus',
      'rejectionReason',
      'removalReason',
      'submittedAt',
      'pendingEdit',
      'hasPendingEdit',
    ]) {
      expect(dto).not.toHaveProperty(key);
    }
    const json = JSON.stringify(dto);
    expect(json).not.toContain(owner.userId);
    expect(json).not.toContain('example.invalid');
    expect(dto.images).toHaveLength(1);

    const reserved = await getListing(guest, ids.RESERVED);
    expect(reserved).toMatchObject({ id: ids.RESERVED, title: 'a-RESERVED', status: 'RESERVED' });
    const sold = await getListing(guest, ids.SOLD);
    expect(sold).toMatchObject({ id: ids.SOLD, title: 'a-SOLD', status: 'SOLD' });
  });

  it.each(['DRAFT', 'ARCHIVED', 'HIDDEN', 'PENDING', 'REJECTED', 'OTHER'])('answers 404 for %s', async (key) => {
    await expect(getListing(guest, ids[key])).rejects.toMatchObject({ code: 'LISTING_NOT_FOUND', status: 404 });
  });

  it('keeps the member view as it was: owner sees DRAFT with isOwner, others get canMessage', async () => {
    const own = await getListing(owner, ids.DRAFT);
    expect(own).toMatchObject({ isOwner: true, canMessage: false, isFavorite: false });
    const seen = await getListing(member, ids.ACTIVE);
    expect(seen).toMatchObject({ isOwner: false, canMessage: true, isFavorite: false });
    await expect(getListing(member, ids.DRAFT)).rejects.toMatchObject({ code: 'LISTING_NOT_FOUND' });
  });
});

describe('images and metadata as a guest', () => {
  it('only images of APPROVED ACTIVE, RESERVED, or SOLD listings of the default campus are visible', async () => {
    const visible = await db.listingImage.findMany({
      where: { listing: listingVisibleTo(guest), id: { in: Object.keys(ids).filter((k) => k.startsWith('img-')).map((k) => ids[k]) } },
      select: { id: true },
    });
    expect(visible.map((image) => image.id).sort()).toEqual(
      [ids['img-ACTIVE'], ids['img-RESERVED'], ids['img-SOLD']].sort(),
    );
  });

  it.each(['DRAFT', 'HIDDEN', 'ARCHIVED', 'PENDING', 'REJECTED', 'OTHER'])('getListingImage answers 404 for the %s listing image', async (key) => {
    await expect(getListingImage(guest, ids[`img-${key}`])).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND', status: 404 });
  });

  it('metadata is limited to the default campus', async () => {
    const meta = await getListingMetadata(guest);
    expect(meta.departments.map((d) => d.name)).toEqual(['Bölüm A']);
  });
});

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? routeFiles(path) : entry === 'route.ts' ? [path] : [];
  });
}

const apiRoot = join(process.cwd(), 'src/app/api');
// Public by design: guest reads (this package), auth/health/ready probes, header status (zero-leak guest state), forum (separate package).
const publicRoutes = new Set(['listings', 'listings/[id]', 'images/[id]', 'metadata', 'header-status']);
const skipped = (route: string) => /^(auth|health|ready|forum)(\/|$)/.test(route);
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

describe('write endpoints answer 401 without a session', () => {
  const routes = routeFiles(apiRoot).map((file) => relative(apiRoot, file).split(sep).slice(0, -1).join('/'));

  it('discovers the API surface', () => {
    expect(routes.length).toBeGreaterThan(40);
  });

  for (const route of routes.filter((r) => !skipped(r))) {
    it(`/api/${route}`, async () => {
      const mod = (await import(/* @vite-ignore */ join(apiRoot, route, 'route.ts'))) as Record<string, unknown>;
      const params = Object.fromEntries([...route.matchAll(/\[(?:\.\.\.)?(\w+)\]/g)].map((m) => [m[1], 'x']));
      for (const method of methods) {
        const handler = mod[method] as ((r: Request, c: unknown) => Promise<Response>) | undefined;
        if (!handler) continue;
        if (method === 'GET' && publicRoutes.has(route)) continue;
        const request = new Request(`http://localhost:3000/api/${route}`, {
          method,
          headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
          // Superset body: PUT /favorites and /blocks validate their body before auth, still no write without a session.
          body: method === 'GET' ? undefined : '{"favorite":true,"blocked":true}',
        });
        const response = await handler(request, { params: Promise.resolve(params) });
        expect(response.status, `${method} /api/${route}`).toBe(401);
      }
    });
  }
});

describe('guest read routes', () => {
  async function get(path: string, headers: Record<string, string> = {}) {
    const route = path.split('?')[0];
    const mod = (await import(/* @vite-ignore */ join(apiRoot, route, 'route.ts'))) as Record<string, (r: Request, c?: unknown) => Promise<Response>>;
    return mod.GET(new Request(`http://localhost:3000/api/${path}`, { headers }), {
      params: Promise.resolve({ id: ids.ACTIVE }),
    });
  }

  it('serves the list, detail and metadata without a session', async () => {
    const list = await get('listings', { 'x-test-client-ip': '203.0.113.1' });
    expect(list.status).toBe(200);
    expect(((await list.json()) as { items: { id: string }[] }).items.map((i) => i.id).sort()).toEqual(
      [ids.ACTIVE, ids.RESERVED].sort(),
    );
    expect((await get('listings/[id]', { 'x-test-client-ip': '203.0.113.1' })).status).toBe(200);
    expect((await get('metadata', { 'x-test-client-ip': '203.0.113.1' })).status).toBe(200);
    const headerStatus = await get('header-status', { 'x-test-client-ip': '203.0.113.1' });
    expect(headerStatus.status).toBe(200);
    expect(await headerStatus.json()).toEqual({
      authenticated: false,
      unreadNotifications: 0,
      unreadMessages: 0,
      isStaff: false,
      displayName: null,
    });
  });

  it('answers 404 when no campus is configured', async () => {
    process.env.DEFAULT_CAMPUS_SLUG = `missing-${run}`;
    try {
      expect((await get('listings', { 'x-test-client-ip': '203.0.113.2' })).status).toBe(404);
    } finally {
      process.env.DEFAULT_CAMPUS_SLUG = slugA;
    }
  });

  it('rate limits guests per client IP (429 + Retry-After) and ignores spoofable headers', async () => {
    const ip = `198.51.100.${(Number.parseInt(run.slice(0, 2), 16) % 200) + 1}`;
    for (let i = 0; i < RATE_LIMITS.guestRead.limit; i += 1) {
      expect((await get('metadata', { 'x-test-client-ip': ip })).status).toBe(200);
    }
    const blocked = await get('metadata', { 'x-test-client-ip': ip, 'x-forwarded-for': '192.0.2.77' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Another trusted client address is unaffected; rotating X-Forwarded-For does not buy a new bucket.
    expect((await get('metadata', { 'x-test-client-ip': '203.0.113.99' })).status).toBe(200);
    expect((await get('metadata', { 'x-test-client-ip': ip, 'x-forwarded-for': '192.0.2.78' })).status).toBe(429);
  });
});
