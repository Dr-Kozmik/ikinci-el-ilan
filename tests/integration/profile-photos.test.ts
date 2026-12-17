import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
const storage = vi.hoisted(() => ({ store: vi.fn(async () => {}), discard: vi.fn(async () => {}), read: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'image/webp', sizeBytes: 16 })) }));
vi.mock('@/lib/storage', () => ({ storeListingImage: storage.store, discardStoredListingImage: storage.discard, readStoredListingImage: storage.read }));
const url = process.env.INTEGRATION_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('An isolated test database is required');
process.env.DATABASE_URL = url;
const { db } = await import('@/lib/db');
const { uploadProfilePhoto, deleteProfilePhoto, getProfilePhoto, listPendingProfilePhotos, reviewProfilePhoto } = await import('@/features/profiles/photos');
let owner: Actor, peer: Actor, moderator: Actor, outsider: Actor;
const users: string[] = [], campuses: string[] = [];
let photo: Blob;
const run = randomUUID().slice(0, 8);
async function actor(campus: string, role: 'USER' | 'MODERATOR' = 'USER'): Promise<Actor> {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.invalid`, name: 'Test', role, profile: { create: { universityId: campus, displayName: 'T****', emailVerifiedAt: new Date() } } } });
  users.push(user.id); return { userId: user.id, id: user.id, universityId: campus, role, displayName: 'T****' };
}
beforeAll(async () => {
  for (let i = 0; i < 2; i++) campuses.push((await db.university.create({ data: { slug: `photo-${run}-${i}`, name: 'Photo test' } })).id);
  owner = await actor(campuses[0]); peer = await actor(campuses[0]); moderator = await actor(campuses[0], 'MODERATOR'); outsider = await actor(campuses[1]);
  photo = new Blob([new Uint8Array(await sharp({ create: { width: 12, height: 12, channels: 3, background: '#163c32' } }).png().toBuffer())], { type: 'image/png' });
});
afterAll(async () => {
  // Audit rows are append-only, retained in this disposable test database.
  const audited = await db.auditLog.findMany({ where: { actorId: { in: users } }, select: { actorId: true } });
  await db.user.deleteMany({ where: { id: { in: users, notIn: audited.map(row => row.actorId!).filter(Boolean) } } });
  for (const id of campuses) if (!(await db.auditLog.count({ where: { universityId: id } }))) await db.university.delete({ where: { id } });
  await db.$disconnect();
});
describe('private moderated profile photos', () => {
  it('re-encodes a photo and keeps it private until approved', async () => {
    const result = await uploadProfilePhoto(owner, photo);
    expect(result.photoStatus).toBe('PENDING');
    expect(storage.store).toHaveBeenCalledOnce();
    const version = new URL(result.photoUrl, 'https://test.invalid').searchParams.get('v');
    await expect(getProfilePhoto(owner, owner.userId, version)).resolves.toMatchObject({ mimeType: 'image/webp' });
    await expect(getProfilePhoto(moderator, owner.userId, version)).resolves.toBeDefined();
    await expect(getProfilePhoto(peer, owner.userId, version)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    await expect(getProfilePhoto(outsider, owner.userId, version)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    const queue = await listPendingProfilePhotos(moderator);
    expect(queue.some(p => p.userId === owner.userId)).toBe(true);
    await expect(reviewProfilePhoto(peer, version!, { decision: 'APPROVE' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await reviewProfilePhoto(moderator, version!, { decision: 'APPROVE' });
    await expect(getProfilePhoto(peer, owner.userId, version)).resolves.toBeDefined();
  });
  it('invalidates approval on replacement, denies stale URLs and removes the stored image', async () => {
    const previous = await db.profile.findUniqueOrThrow({ where: { userId: owner.userId } });
    const result = await uploadProfilePhoto(owner, photo);
    expect(result.photoStatus).toBe('PENDING');
    expect(storage.discard).toHaveBeenCalledWith(previous.photoStorageKey);
    await expect(getProfilePhoto(owner, owner.userId, previous.photoId)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    await expect(reviewProfilePhoto(moderator, previous.photoId!, { decision: 'APPROVE' })).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    const current = await db.profile.findUniqueOrThrow({ where: { userId: owner.userId } });
    await expect(reviewProfilePhoto(moderator, current.photoId!, { decision: 'REJECT' })).rejects.toBeDefined();
    await reviewProfilePhoto(moderator, current.photoId!, { decision: 'REJECT', reason: 'Kişisel bilgi içeriyor.' });
    await expect(getProfilePhoto(peer, owner.userId, current.photoId)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    await deleteProfilePhoto(owner);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: owner.userId } })).photoId).toBeNull();
    await expect(getProfilePhoto(owner, owner.userId, null)).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
  });
  it('rejects oversized and unsupported input before touching storage', async () => {
    const count = storage.store.mock.calls.length;
    await expect(uploadProfilePhoto(peer, new Blob(['not an image'], { type: 'image/png' }))).rejects.toMatchObject({ code: 'IMAGE_TYPE_UNSUPPORTED' });
    await expect(uploadProfilePhoto(peer, new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]))).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
    expect(storage.store.mock.calls.length).toBe(count);
  });
});
