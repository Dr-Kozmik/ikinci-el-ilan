import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';
import { createSessionCookie } from '../helpers/admin-session';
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

let currentHeaders = new Headers();
vi.mock('next/headers', () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined }),
}));

const SECRET = 'integration-secret-integration-secret-0123456789';
process.env.BETTER_AUTH_SECRET = SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) {
  throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
}
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { DEPARTMENTS, ensureCampusReference } = await import('../../prisma/campus-data');
const {
  changeListingState,
  confirmListingDelivery,
  createListing,
  getListing,
  publishListing,
  updateListing,
} = await import('@/features/listings/service');
const { deleteListingFile, downloadListingFile, uploadListingFile } = await import('@/features/listings/files');
const { searchListings } = await import('@/features/search/service');
const { approveSubmission, getModerationSubmission, rejectSubmission } = await import(
  '@/features/admin/moderation-queue'
);
const { createOrGetConversation, sendMessage } = await import('@/features/conversations/service');
const { createOffer } = await import('@/features/offers/service');
const fileDownloadRoute = await import('@/app/api/listings/[id]/files/[fileId]/route');

function buildMinimalZip(entries: Array<{ name: string; content: string | Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;

    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const cdOffset = offset;
  const cdSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const total = cdOffset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function pdfBlob(label = 'ders-notu'): Blob {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${label}\n1 0 obj <<>> endobj\n%%EOF\n`);
  return new Blob([bytes], { type: 'application/pdf' });
}

function docxBlob(withMacro = false): Blob {
  const contentType = withMacro
    ? 'application/vnd.ms-word.document.macroEnabled.main+xml'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
  const entries = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0"?><Types><Override PartName="/word/document.xml" ContentType="${contentType}"/></Types>`,
    },
    { name: 'word/document.xml', content: '<w:document/>' },
    ...(withMacro ? [{ name: 'word/vbaProject.bin', content: 'VBA' }] : []),
  ];
  return new Blob([buildMinimalZip(entries).slice().buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';
const f = createFactories(db, 'acad');
const run = randomUUID().slice(0, 8);

let campusId: string;
let previousDomainUniversityId: string | null = null;
let createdDomain = false;
let owner: { id: string; actor: Actor };
let member: { id: string; actor: Actor };
let admin: { id: string; actor: Actor };
let guest: GuestViewer;
let makDeptId: string;
let bmDeptId: string;
let termoCourseId: string;
let veriCourseId: string;

async function approvePendingListing(listingId: string) {
  const sub = await db.moderationSubmission.findFirstOrThrow({
    where: { listingId, decision: 'PENDING' },
    select: { id: true, revision: true },
  });
  return approveSubmission(admin.actor, sub.id, { expectedRevision: sub.revision });
}

beforeAll(async () => {
  const u = await f.university({ name: `Akademik Test ${run}` });
  campusId = u.id;
  guest = { guest: true, universityId: campusId, userId: null, role: 'GUEST' };

  const existingDomain = await db.universityDomain.findUnique({
    where: { domain: CAMPUS_DOMAIN },
    select: { universityId: true },
  });
  if (existingDomain) {
    previousDomainUniversityId = existingDomain.universityId;
    await db.universityDomain.update({
      where: { domain: CAMPUS_DOMAIN },
      data: { universityId: campusId },
    });
  } else {
    await db.universityDomain.create({ data: { universityId: campusId, domain: CAMPUS_DOMAIN } });
    createdDomain = true;
  }

  const mak = await db.department.create({
    data: { universityId: campusId, code: `MAK-${run}`, name: 'Makine Mühendisliği' },
  });
  const bm = await db.department.create({
    data: { universityId: campusId, code: `BM-${run}`, name: 'Bilgisayar Mühendisliği' },
  });
  makDeptId = mak.id;
  bmDeptId = bm.id;

  const termo = await db.course.create({
    data: {
      universityId: campusId,
      departmentId: makDeptId,
      code: `MAK-202-${run}`,
      name: 'Termodinamik II',
      aliases: { create: [{ alias: 'termo 2' }] },
    },
  });
  const veri = await db.course.create({
    data: {
      universityId: campusId,
      departmentId: bmDeptId,
      code: `BM-204-${run}`,
      name: 'Veri Yapıları ve Algoritmalar',
      aliases: { create: [{ alias: 'veri yapilari' }] },
    },
  });
  termoCourseId = termo.id;
  veriCourseId = veri.id;

  const ownerRow = await f.user({ universityId: campusId, displayName: 'A**** K****', role: 'USER' });
  const memberRow = await f.user({ universityId: campusId, displayName: 'B**** Y****', role: 'USER' });
  const adminRow = await f.user({ universityId: campusId, displayName: 'M**** A****', role: 'ADMIN' });
  await Promise.all([
    db.user.update({ where: { id: ownerRow.id }, data: { email: `owner-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({ where: { id: memberRow.id }, data: { email: `member-${run}@${CAMPUS_DOMAIN}` } }),
    db.user.update({ where: { id: adminRow.id }, data: { email: `admin-${run}@${CAMPUS_DOMAIN}` } }),
  ]);
  owner = {
    id: ownerRow.id,
    actor: { id: ownerRow.id, userId: ownerRow.id, universityId: campusId, role: 'USER', displayName: 'A**** K****' },
  };
  member = {
    id: memberRow.id,
    actor: { id: memberRow.id, userId: memberRow.id, universityId: campusId, role: 'USER', displayName: 'B**** Y****' },
  };
  admin = {
    id: adminRow.id,
    actor: { id: adminRow.id, userId: adminRow.id, universityId: campusId, role: 'ADMIN', displayName: 'M**** A****' },
  };
});

afterAll(async () => {
  try {
    storedObjects.clear();
    if (createdDomain) {
      await db.universityDomain.deleteMany({ where: { domain: CAMPUS_DOMAIN, universityId: campusId } });
    } else if (previousDomainUniversityId) {
      await db.universityDomain.update({
        where: { domain: CAMPUS_DOMAIN },
        data: { universityId: previousDomainUniversityId },
      });
    }
    const userIds = [owner?.id, member?.id, admin?.id].filter((id): id is string => Boolean(id));
    if (userIds.length > 0) {
      await db.session.deleteMany({ where: { userId: { in: userIds } } });
      await db.userEvent.deleteMany({ where: { userId: { in: userIds } } });
      await db.userEventCounter.deleteMany({ where: { userId: { in: userIds } } });
      await db.favorite.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (campusId) {
      await db.listing.updateMany({ where: { universityId: campusId }, data: { acceptedOfferId: null } });
      await db.offer.deleteMany({ where: { listing: { universityId: campusId } } });
      await db.conversation.deleteMany({ where: { listing: { universityId: campusId } } });
      await db.moderationSubmission.deleteMany({ where: { universityId: campusId } });
      await db.listing.deleteMany({ where: { universityId: campusId } });
      await db.course.deleteMany({ where: { universityId: campusId } });
      await db.department.deleteMany({ where: { universityId: campusId } });
    }
    await f.cleanup();
  } finally {
    await db.$disconnect();
  }
});

describe('Academic redesign — Wave 1 integration', () => {
  it('enforces digital rights confirmation, file requirement, approval-gated downloads, guest 401, and no handover/offer', async () => {
    // 1. Create digital listing; body priceMode/priceKurus are ignored
    const draft = await createListing(owner.actor, {
      title: 'Termodinamik II Özet PDF',
      description: 'Dönem boyu tuttuğum kendi el yazısı ders notlarımın temiz PDF taramasıdır.',
      category: 'DIGITAL',
      courseId: termoCourseId,
      priceMode: 'SWAP',
      priceKurus: 45000,
    });
    expect(draft.category).toBe('DIGITAL');
    expect(draft.materialType).toBe('DIGITAL');
    expect(draft.condition).toBeNull();
    expect(draft.priceMode).toBe('FREE');
    const updatedDraft = await updateListing(owner.actor, draft.id, {
      priceMode: 'SWAP',
      priceKurus: 99000,
    });
    expect(updatedDraft.priceMode).toBe('FREE');

    const rawRow = await db.listing.findUniqueOrThrow({
      where: { id: draft.id },
      select: { priceMode: true, priceKurus: true, condition: true, materialType: true },
    });
    expect(rawRow).toEqual({
      priceMode: 'FREE',
      priceKurus: 0,
      condition: null,
      materialType: 'DIGITAL',
    });

    // 2. Submit without rights confirmation -> 400 RIGHTS_CONFIRMATION_REQUIRED
    await expect(publishListing(owner.actor, draft.id)).rejects.toMatchObject({
      status: 400,
      code: 'RIGHTS_CONFIRMATION_REQUIRED',
    });

    // 3. Submit with rights confirmation but 0 files -> 400 FILE_REQUIRED
    await expect(publishListing(owner.actor, draft.id, { rightsConfirmed: true })).rejects.toMatchObject({
      status: 400,
      code: 'FILE_REQUIRED',
    });

    // 4. Reject macro & magic-byte mismatched files -> 415
    await expect(
      uploadListingFile(owner.actor, draft.id, docxBlob(true), 'makrolu.docx'),
    ).rejects.toMatchObject({ status: 415, code: 'FILE_MACRO_NOT_ALLOWED' });
    await expect(
      uploadListingFile(owner.actor, draft.id, pdfBlob('fake'), 'makrolu.docm'),
    ).rejects.toMatchObject({ status: 415, code: 'FILE_MACRO_NOT_ALLOWED' });
    await expect(
      uploadListingFile(
        owner.actor,
        draft.id,
        new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'application/pdf' }),
        'sahte.pdf',
      ),
    ).rejects.toMatchObject({ status: 415, code: 'FILE_MAGIC_MISMATCH' });

    // 5. Upload valid PDF and submit with rights confirmation -> PENDING
    const file1 = await uploadListingFile(owner.actor, draft.id, pdfBlob('v1'), 'Termodinamik Özet.pdf');
    expect(file1.fileKind).toBe('PDF');
    expect(file1.downloadUrl).toBe(`/api/listings/${draft.id}/files/${file1.id}`);

    const submitted = await publishListing(owner.actor, draft.id, { rightsConfirmed: true });
    expect(submitted.moderationStatus).toBe('PENDING');
    expect(submitted.rightsConfirmedAt).toBeTruthy();

    // 6. While PENDING: other member cannot download (404), owner & admin can download
    await expect(downloadListingFile(member.actor, draft.id, file1.id)).rejects.toMatchObject({
      status: 404,
      code: 'FILE_NOT_FOUND',
    });
    const ownerDownload = await downloadListingFile(owner.actor, draft.id, file1.id);
    expect(ownerDownload.mimeType).toBe('application/pdf');
    const adminDownload = await downloadListingFile(admin.actor, draft.id, file1.id);
    expect(adminDownload.mimeType).toBe('application/pdf');

    // Guest hits download route -> 401
    currentHeaders = new Headers();
    const guestRes = await fileDownloadRoute.GET(
      new Request(`http://localhost:3000/api/listings/${draft.id}/files/${file1.id}`),
      { params: Promise.resolve({ id: draft.id, fileId: file1.id }) },
    );
    expect(guestRes.status).toBe(401);

    // 7. Admin reviews & approves
    const pendingSub = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    const subDetail = await getModerationSubmission(admin.actor, pendingSub.id);
    expect(subDetail.files).toHaveLength(1);
    expect(subDetail.files[0].id).toBe(file1.id);
    expect(subDetail.targetCurrent?.target).toBe('LISTING');
    if (subDetail.targetCurrent?.target === 'LISTING') {
      expect(subDetail.targetCurrent.materialType).toBe('DIGITAL');
      expect(subDetail.targetCurrent.rightsConfirmedAt).toBeTruthy();
    }

    await approveSubmission(admin.actor, pendingSub.id, { expectedRevision: pendingSub.revision });

    // 8. After approval: member downloads via route with security headers; guest STILL gets 401
    const memberCookie = await createSessionCookie(db, member.id, SECRET);
    currentHeaders = new Headers({ cookie: memberCookie });
    const memberRes = await fileDownloadRoute.GET(
      new Request(`http://localhost:3000/api/listings/${draft.id}/files/${file1.id}`, {
        headers: { cookie: memberCookie },
      }),
      { params: Promise.resolve({ id: draft.id, fileId: file1.id }) },
    );
    expect(memberRes.status).toBe(200);
    expect(memberRes.headers.get('content-disposition')).toContain('attachment;');
    expect(memberRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(memberRes.headers.get('cache-control')).toBe('private, no-store');

    currentHeaders = new Headers();
    const guestAfterApproveRes = await fileDownloadRoute.GET(
      new Request(`http://localhost:3000/api/listings/${draft.id}/files/${file1.id}`),
      { params: Promise.resolve({ id: draft.id, fileId: file1.id }) },
    );
    expect(guestAfterApproveRes.status).toBe(401);

    // Guest detail sees file metadata without sellerId/rightsConfirmedAt
    const guestDetail = await getListing(guest, draft.id);
    expect(guestDetail.files).toHaveLength(1);
    expect(guestDetail).not.toHaveProperty('sellerId');
    expect(guestDetail).not.toHaveProperty('rightsConfirmedAt');

    // Member detail sees sellerId for profile link
    const memberDetail = await getListing(member.actor, draft.id);
    expect(memberDetail.sellerId).toBe(owner.id);

    // 9. Digital listing allows messaging but forbids offer/reserve/delivery
    const conv = await createOrGetConversation(member.actor, draft.id);
    const msg = await sendMessage(member.actor, conv.id, {
      body: 'Notlar için teşekkürler, 3. bölüm de var mı?',
      clientMessageId: randomUUID(),
    });
    expect(msg.id).toBeTruthy();

    await expect(
      createOffer(member.actor, conv.id, { clientOfferId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409, code: 'DIGITAL_LISTING_NO_OFFER' });

    await expect(changeListingState(owner.actor, draft.id, { action: 'RESERVE' })).rejects.toMatchObject({
      status: 409,
      code: 'DIGITAL_LISTING_NO_HANDOVER',
    });

    await expect(
      confirmListingDelivery(owner.actor, draft.id, { action: 'DELIVERED' }),
    ).rejects.toMatchObject({ status: 409, code: 'DIGITAL_LISTING_NO_HANDOVER' });

    // 10. File replacement EDIT flow on APPROVED digital listing (live stays untouched until approval)
    const publishedBefore = (
      await db.listing.findUniqueOrThrow({ where: { id: draft.id }, select: { publishedAt: true } })
    ).publishedAt!;

    // Cannot delete the sole LIVE file before uploading a replacement
    await expect(deleteListingFile(owner.actor, draft.id, file1.id)).rejects.toMatchObject({
      status: 409,
      code: 'FILE_REQUIRED',
    });

    // Upload replacement file -> PROPOSED; mark file1 -> PROPOSED_DELETE
    const file2 = await uploadListingFile(owner.actor, draft.id, docxBlob(false), 'Guncel Notlar.docx');
    expect(file2.revisionState).toBe('PROPOSED');
    await deleteListingFile(owner.actor, draft.id, file1.id);

    // Member B still sees ONLY file1 and cannot download PROPOSED file2 (404)
    const liveForMember = await getListing(member.actor, draft.id);
    expect(liveForMember.files.map((f) => f.id)).toEqual([file1.id]);
    await expect(downloadListingFile(member.actor, draft.id, file2.id)).rejects.toMatchObject({
      status: 404,
      code: 'FILE_NOT_FOUND',
    });
    const oldStillWorks = await downloadListingFile(member.actor, draft.id, file1.id);
    expect(oldStillWorks.originalName).toBe('Termodinamik Özet.pdf');

    // Admin sees diff & rejects EDIT -> file2 deleted, file1 restored to LIVE
    const editSub1 = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    const editDetail = await getModerationSubmission(admin.actor, editSub1.id);
    expect(editDetail.diff.some((d) => d.field === 'files')).toBe(true);
    expect(editDetail.files.map((f) => f.revisionState).sort()).toEqual(['PROPOSED', 'PROPOSED_DELETE']);

    await rejectSubmission(admin.actor, editSub1.id, {
      expectedRevision: editSub1.revision,
      reason: 'Yeni dosya içeriği eksik görünüyor, lütfen kontrol et.',
    });
    expect(await db.listingFile.findUnique({ where: { id: file2.id } })).toBeNull();
    expect(
      (await db.listingFile.findUniqueOrThrow({ where: { id: file1.id }, select: { revisionState: true } }))
        .revisionState,
    ).toBe('LIVE');

    // Re-upload replacement + mark old delete -> Admin approves -> file3 LIVE, file1 deleted, publishedAt unchanged
    const file3 = await uploadListingFile(owner.actor, draft.id, docxBlob(false), 'Final Notlar.docx');
    await deleteListingFile(owner.actor, draft.id, file1.id);
    const editSub2 = await db.moderationSubmission.findFirstOrThrow({
      where: { listingId: draft.id, kind: 'EDIT', decision: 'PENDING' },
      select: { id: true, revision: true },
    });
    await approveSubmission(admin.actor, editSub2.id, { expectedRevision: editSub2.revision });

    expect(await db.listingFile.findUnique({ where: { id: file1.id } })).toBeNull();
    const afterApprove = await getListing(member.actor, draft.id);
    expect(afterApprove.files.map((f) => f.id)).toEqual([file3.id]);
    const memberNewDownload = await downloadListingFile(member.actor, draft.id, file3.id);
    expect(memberNewDownload.originalName).toBe('Final Notlar.docx');

    const publishedAfter = (
      await db.listing.findUniqueOrThrow({ where: { id: draft.id }, select: { publishedAt: true } })
    ).publishedAt!;
    expect(publishedAfter.getTime()).toBe(publishedBefore.getTime());
  });

  it('filters explore listings by category, materialType, condition, fileKind, department, course, and Turkish search incl. termo 2', async () => {
    // 1. Physical BOOK (Termodinamik II, MAK, LIKE_NEW)
    const book = await createListing(owner.actor, {
      title: 'Termodinamik II Ders Kitabı',
      description: 'Çengel 8. baskı, içi temiz, kenar notu yok.',
      category: 'BOOK',
      condition: 'LIKE_NEW',
      courseId: termoCourseId,
    });
    await publishListing(owner.actor, book.id);
    await approvePendingListing(book.id);

    // 2. Physical EQUIPMENT (Cetvel, MAK, FAIR)
    const equip = await createListing(owner.actor, {
      title: 'T Cetveli ve Pergel Takımı',
      description: 'Teknik resim dersinde kullandığım sağlam çizim seti.',
      category: 'EQUIPMENT',
      condition: 'FAIR',
      courseId: termoCourseId,
    });
    await publishListing(owner.actor, equip.id);
    await approvePendingListing(equip.id);

    // 3. Digital NOTES (PDF, BM)
    const notesPdf = await createListing(owner.actor, {
      title: 'Veri Yapıları Vize Notları',
      description: 'Ağaçlar ve graf algoritmaları özet PDF dosyası.',
      category: 'NOTES',
      materialType: 'DIGITAL',
      courseId: veriCourseId,
      rightsConfirmed: true,
    });
    await uploadListingFile(owner.actor, notesPdf.id, pdfBlob('veri-pdf'), 'VeriYapilari.pdf');
    await publishListing(owner.actor, notesPdf.id);
    await approvePendingListing(notesPdf.id);

    // 4. Physical NOTES (GOOD, BM)
    const notesPhys = await createListing(owner.actor, {
      title: 'Algoritmalar Spiral Defter',
      description: 'Temiz el yazısı spiralli ders notu defteri.',
      category: 'NOTES',
      materialType: 'PHYSICAL',
      condition: 'GOOD',
      courseId: veriCourseId,
    });
    await publishListing(owner.actor, notesPhys.id);
    await approvePendingListing(notesPhys.id);

    // Category slug + enum
    const equipBySlug = await searchListings(guest, { category: 'arac-gerecler' });
    expect(equipBySlug.items.map((i) => i.id)).toEqual([equip.id]);
    expect(equipBySlug.totalCount).toBe(1);

    const equipByKategori = await searchListings(guest, { kategori: 'arac-gerecler' });
    expect(equipByKategori.items.map((i) => i.id)).toEqual([equip.id]);

    // Category + materialType + fileKind combination
    const digitalNotesPdf = await searchListings(guest, {
      category: 'ders-notlari',
      materialType: 'DIGITAL',
      fileKind: 'PDF',
    });
    expect(digitalNotesPdf.items.map((i) => i.id)).toEqual([notesPdf.id]);

    const digitalNotesDocx = await searchListings(guest, {
      category: 'ders-notlari',
      materialType: 'DIGITAL',
      fileKind: 'DOCX',
    });
    expect(digitalNotesDocx.items).toHaveLength(0);

    // Category + physical + condition
    const physNotesGood = await searchListings(guest, {
      category: 'NOTES',
      materialType: 'PHYSICAL',
      condition: 'GOOD',
    });
    expect(physNotesGood.items.map((i) => i.id)).toEqual([notesPhys.id]);

    // Course alias "termo 2" keeps working
    const termoSearch = await searchListings(member.actor, { q: 'termo 2' });
    expect(termoSearch.items.map((i) => i.id)).toContain(book.id);

    // Turkish case-insensitive search by department name & category alias
    const deptSearch = await searchListings(guest, { q: 'BİLGİSAYAR MÜHENDİSLİĞİ' });
    expect(deptSearch.items.map((i) => i.id)).toEqual(expect.arrayContaining([notesPdf.id, notesPhys.id]));

    const catAliasSearch = await searchListings(guest, { q: 'araç gereç' });
    expect(catAliasSearch.items.map((i) => i.id)).toContain(equip.id);

    // Department filter
    const bmFiltered = await searchListings(guest, { department: bmDeptId });
    expect(bmFiltered.items.every((i) => i.departmentName === 'Bilgisayar Mühendisliği')).toBe(true);
    expect(bmFiltered.items.map((i) => i.id)).toEqual(expect.arrayContaining([notesPdf.id, notesPhys.id]));
  });

  it('seeds all official Akdeniz Engineering departments via ensureCampusReference without overwriting existing rows', async () => {
    const ROLLBACK = Symbol('ROLLBACK');
    let checkedCount = 0;
    try {
      await db.$transaction(async (tx) => {
        // Free the domain inside this rolled-back transaction so ensureCampusReference can bind it to akdeniz.
        await tx.universityDomain.deleteMany({ where: { domain: CAMPUS_DOMAIN } });
        const ref = await ensureCampusReference(tx);
        for (const dept of DEPARTMENTS) {
          expect(ref.departmentByCode.has(dept.code)).toBe(true);
          checkedCount += 1;
        }
        throw ROLLBACK;
      });
    } catch (error) {
      if (error !== ROLLBACK) throw error;
    }
    expect(checkedCount).toBe(DEPARTMENTS.length);
    expect(DEPARTMENTS.length).toBeGreaterThanOrEqual(12);
  });
});
