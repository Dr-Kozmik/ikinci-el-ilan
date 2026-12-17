import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import { createFactories } from '../helpers/factories';

const storedObjects = vi.hoisted(() => new Map<string, { bytes: Uint8Array; mimeType: string }>());

const storageMocks = vi.hoisted(() => ({
  readStoredListingImage: vi.fn(async () => ({
    body: new ReadableStream(),
    mimeType: 'image/webp',
    sizeBytes: 10,
  })),
  storeListingImage: vi.fn(async () => {}),
  discardStoredListingImage: vi.fn(async () => {}),
  storeListingFile: vi.fn(async (key: string, bytes: Uint8Array, mimeType: string) => {
    storedObjects.set(key, { bytes: new Uint8Array(bytes), mimeType });
  }),
  readStoredListingFile: vi.fn(async (key: string, expected: { mimeType: string; sizeBytes: number }) => {
    const entry = storedObjects.get(key);
    const bytes = entry?.bytes ?? new Uint8Array(expected.sizeBytes);
    return {
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      }),
      mimeType: expected.mimeType,
      sizeBytes: expected.sizeBytes,
    };
  }),
  discardStoredListingFile: vi.fn(async (key: string) => {
    storedObjects.delete(key);
  }),
}));

vi.mock('@/lib/storage', () => storageMocks);

const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) {
  throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
}
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { createListing, publishListing } = await import('@/features/listings/service');
const { deleteListingFile, uploadListingFile } = await import('@/features/listings/files');
const { approveSubmission } = await import('@/features/admin/moderation-queue');
const { createReport, reviewReport } = await import('@/features/moderation/service');

function pdfBlob(label: string): Blob {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${label}\n1 0 obj <<>> endobj\n%%EOF\n`);
  return new Blob([bytes], { type: 'application/pdf' });
}

const f = createFactories(db, 'repfile');
const run = randomUUID().slice(0, 8);

let campusId: string;
let owner: { id: string; actor: Actor };
let reporter: { id: string; actor: Actor };
let moderator: { id: string; actor: Actor };

beforeAll(async () => {
  const u = await f.university({ name: `Report File Cleanup ${run}` });
  campusId = u.id;

  const ownerRow = await f.user({ universityId: campusId, displayName: 'O**** K****', role: 'USER' });
  const reporterRow = await f.user({ universityId: campusId, displayName: 'R**** Y****', role: 'USER' });
  const modRow = await f.user({ universityId: campusId, displayName: 'M**** A****', role: 'MODERATOR' });

  owner = {
    id: ownerRow.id,
    actor: { id: ownerRow.id, userId: ownerRow.id, universityId: campusId, role: 'USER', displayName: 'O**** K****' },
  };
  reporter = {
    id: reporterRow.id,
    actor: {
      id: reporterRow.id,
      userId: reporterRow.id,
      universityId: campusId,
      role: 'USER',
      displayName: 'R**** Y****',
    },
  };
  moderator = {
    id: modRow.id,
    actor: {
      id: modRow.id,
      userId: modRow.id,
      universityId: campusId,
      role: 'MODERATOR',
      displayName: 'M**** A****',
    },
  };
});

afterAll(async () => {
  try {
    storedObjects.clear();
    const userIds = [owner?.id, reporter?.id, moderator?.id].filter((id): id is string => Boolean(id));
    if (userIds.length > 0) {
      await db.userEvent.deleteMany({ where: { userId: { in: userIds } } });
      await db.userEventCounter.deleteMany({ where: { userId: { in: userIds } } });
      await db.notification.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (campusId) {
      await db.moderationAction.deleteMany({
        where: {
          OR: [{ report: { universityId: campusId } }, { submission: { universityId: campusId } }],
        },
      });
      await db.report.deleteMany({ where: { universityId: campusId } });
      await db.moderationSubmission.deleteMany({ where: { universityId: campusId } });
      await db.listing.deleteMany({ where: { universityId: campusId } });
    }
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('reviewReport HIDE_LISTING S3 cleanup', () => {
  it('deletes PROPOSED ListingFile rows and discards their S3 keys while preserving LIVE files', async () => {
    const draft = await createListing(owner.actor, {
      title: 'Termodinamik II Ders Notu',
      description: 'Kendi el yazısı ders notlarımın taranmış PDF kopyası.',
      category: 'DIGITAL',
    });

    const liveFile = await uploadListingFile(owner.actor, draft.id, pdfBlob('live-v1'), 'DersNotuV1.pdf');
    await publishListing(owner.actor, draft.id, { rightsConfirmed: true });

    const initialSub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(moderator.actor, initialSub.id, { expectedRevision: initialSub.revision });

    // Trigger a pending EDIT with a newly uploaded PROPOSED file and a PROPOSED_DELETE on the live file
    const proposedFile = await uploadListingFile(owner.actor, draft.id, pdfBlob('proposed-v2'), 'DersNotuV2.pdf');
    await deleteListingFile(owner.actor, draft.id, liveFile.id);

    const [liveRowBefore, proposedRowBefore] = await Promise.all([
      db.listingFile.findUniqueOrThrow({ where: { id: liveFile.id }, select: { storageKey: true, revisionState: true } }),
      db.listingFile.findUniqueOrThrow({
        where: { id: proposedFile.id },
        select: { storageKey: true, revisionState: true },
      }),
    ]);
    expect(liveRowBefore.revisionState).toBe('PROPOSED_DELETE');
    expect(proposedRowBefore.revisionState).toBe('PROPOSED');
    expect(storedObjects.has(liveRowBefore.storageKey)).toBe(true);
    expect(storedObjects.has(proposedRowBefore.storageKey)).toBe(true);

    storageMocks.discardStoredListingFile.mockClear();

    // Another member reports the listing, and a moderator hides it via reviewReport
    const report = await createReport(reporter.actor, {
      listingId: draft.id,
      reason: 'İçerik telif veya topluluk kurallarına aykırı görünüyor.',
    });

    const outcome = await reviewReport(moderator.actor, report.id, {
      action: 'HIDE_LISTING',
      reason: 'Rapor incelemesi sonucu ilan yayından kaldırıldı.',
    });
    expect(outcome).toEqual({ ok: true, status: 'RESOLVED' });

    // Listing is now HIDDEN / REMOVED and pending EDIT submission is WITHDRAWN
    const hiddenListing = await db.listing.findUniqueOrThrow({
      where: { id: draft.id },
      select: { status: true, moderationStatus: true },
    });
    expect(hiddenListing).toEqual({ status: 'HIDDEN', moderationStatus: 'REMOVED' });

    const pendingSubs = await db.moderationSubmission.findMany({
      where: { listingId: draft.id, decision: 'PENDING' },
    });
    expect(pendingSubs).toHaveLength(0);

    // PROPOSED ListingFile row is deleted from DB; LIVE file row remains and is restored to LIVE
    expect(await db.listingFile.findUnique({ where: { id: proposedFile.id } })).toBeNull();
    const liveRowAfter = await db.listingFile.findUniqueOrThrow({
      where: { id: liveFile.id },
      select: { revisionState: true, storageKey: true },
    });
    expect(liveRowAfter.revisionState).toBe('LIVE');

    // S3 cleanup called ONLY for the PROPOSED file's storageKey
    expect(storageMocks.discardStoredListingFile).toHaveBeenCalledTimes(1);
    expect(storageMocks.discardStoredListingFile).toHaveBeenCalledWith(proposedRowBefore.storageKey);
    expect(storedObjects.has(proposedRowBefore.storageKey)).toBe(false);
    expect(storedObjects.has(liveRowBefore.storageKey)).toBe(true);
  });
});
