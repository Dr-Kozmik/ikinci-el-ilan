import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/permissions';
import type { GuestViewer } from '@/lib/viewer';
import { createFactories } from '../helpers/factories';

const storedObjects = vi.hoisted(() => new Map<string, { bytes: Uint8Array; mimeType: string }>());

const storageMocks = vi.hoisted(() => ({
  readStoredListingImage: vi.fn(async () => ({ body: new ReadableStream(), mimeType: 'image/webp', sizeBytes: 10 })),
  storeListingImage: vi.fn(async () => {}),
  discardStoredListingImage: vi.fn(async () => {}),
  storeListingFile: vi.fn(async (key: string, bytes: Uint8Array, mimeType: string) => {
    storedObjects.set(key, { bytes: new Uint8Array(bytes), mimeType });
  }),
  readStoredListingFile: vi.fn(async (key: string, expected: { mimeType: string; sizeBytes: number }) => {
    const bytes = storedObjects.get(key)?.bytes ?? new Uint8Array(expected.sizeBytes);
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
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationUrl) throw new Error('INTEGRATION_DATABASE_URL must point to the migrated test database.');
process.env.DATABASE_URL = integrationUrl;

const { db } = await import('@/lib/db');
const { createPost, createTopic, getTopic, listPosts } = await import('@/features/forum/service');
const { hidePost } = await import('@/features/forum/moderation');
const { deleteTopicAttachment, readForumAttachment, uploadPostAttachment, uploadTopicAttachment } = await import(
  '@/features/forum/attachments'
);
const { approveSubmission, getModerationSubmission, rejectSubmission } = await import(
  '@/features/admin/moderation-queue'
);

const f = createFactories(db, 'fatt');

function pdfBlob(label = 'not'): Blob {
  return new Blob([new TextEncoder().encode(`%PDF-1.7\n% ${label}\n1 0 obj <<>> endobj\n%%EOF\n`)], {
    type: 'application/pdf',
  });
}

async function pngBlob(): Promise<Blob> {
  const bytes = await sharp({ create: { width: 16, height: 12, channels: 3, background: '#FF9000' } })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: 'image/png' });
}

function asActor(row: { id: string }, universityId: string, role: Actor['role'] = 'USER'): Actor {
  return { id: row.id, userId: row.id, universityId, role, displayName: 'Test' } as Actor;
}

async function pendingSubmission(topicId: string) {
  return db.moderationSubmission.findFirstOrThrow({
    where: { topicId, decision: 'PENDING' },
    select: { id: true, revision: true, kind: true, snapshot: true },
  });
}

let author: Actor;
let member: Actor;
let moderator: Actor;
let guest: GuestViewer;
let categoryId: string;

beforeAll(async () => {
  const campus = await f.campus();
  const uni = campus.university.id;
  author = asActor(campus.member, uni);
  member = asActor(campus.other, uni);
  moderator = asActor(campus.moderator, uni, 'MODERATOR');
  guest = { guest: true, universityId: uni, userId: null, role: 'GUEST' };
  categoryId = (await f.category({ universityId: uni })).id;
});

afterAll(async () => {
  storedObjects.clear();
  await f.cleanup();
  await db.$disconnect();
});

describe('forum attachments (images and documents, 10 MB, admin-reviewed on topics)', () => {
  it('keeps topic attachments private until approval, then routes later changes through an EDIT review', async () => {
    const topic = await createTopic(author, {
      categoryId,
      title: 'Sayısal analiz çalışma notları',
      body: 'Vize öncesi çözdüğüm soruları paylaşıyorum, ekte PDF var.',
    });
    const pdf = await uploadTopicAttachment(author, topic.id, pdfBlob('vize'), 'Vize Soruları.pdf');
    expect(pdf).toMatchObject({ kind: 'PDF', revisionState: 'LIVE', url: `/api/forum/attachments/${pdf.id}` });

    // The INITIAL submission is refreshed so moderators review the topic with its files.
    const initial = await pendingSubmission(topic.id);
    expect(initial.kind).toBe('INITIAL');
    expect((initial.snapshot as { attachmentIds?: string[] }).attachmentIds).toEqual([pdf.id]);
    const review = await getModerationSubmission(moderator, initial.id);
    expect(review.files.map((file) => file.id)).toEqual([pdf.id]);

    // Pending topic: invisible to other members and guests, visible to the author and staff.
    await expect(readForumAttachment(member, pdf.id)).rejects.toMatchObject({ status: 404 });
    await expect(readForumAttachment(guest, pdf.id)).rejects.toMatchObject({ status: 404 });
    await expect(readForumAttachment(author, pdf.id)).resolves.toMatchObject({ mimeType: 'application/pdf' });
    await expect(readForumAttachment(moderator, pdf.id)).resolves.toMatchObject({ kind: 'PDF' });

    // Staff may approve (also their own content since 2026-12-17).
    await approveSubmission(moderator, initial.id, { expectedRevision: initial.revision });
    await expect(readForumAttachment(member, pdf.id)).resolves.toMatchObject({ originalName: 'Vize Soruları.pdf' });
    // Documents need a signed-in member; guests get 401 instead of the bytes.
    await expect(readForumAttachment(guest, pdf.id)).rejects.toMatchObject({ status: 401 });
    expect((await getTopic(member, topic.id)).attachments?.map((a) => a.id)).toEqual([pdf.id]);

    // Approved topic: a new image waits as PROPOSED and the live PDF stays until the edit is approved.
    const image = await uploadTopicAttachment(author, topic.id, await pngBlob(), 'tahta.png');
    expect(image).toMatchObject({ kind: 'IMAGE', revisionState: 'PROPOSED', mimeType: 'image/webp' });
    expect(image.originalName).toBe('tahta.webp');
    await deleteTopicAttachment(author, topic.id, pdf.id);

    const memberView = await getTopic(member, topic.id);
    expect(memberView.attachments?.map((a) => a.id)).toEqual([pdf.id]);
    expect(memberView.pendingEdit).toBeNull();
    await expect(readForumAttachment(member, image.id)).rejects.toMatchObject({ status: 404 });
    await expect(readForumAttachment(member, pdf.id)).resolves.toBeTruthy();

    const authorView = await getTopic(author, topic.id);
    expect(authorView.pendingEdit?.proposedAttachments?.map((a) => a.id)).toEqual([image.id]);
    expect(authorView.pendingEdit?.deletedAttachmentIds).toEqual([pdf.id]);

    const edit = await pendingSubmission(topic.id);
    expect(edit.kind).toBe('EDIT');
    const editReview = await getModerationSubmission(moderator, edit.id);
    expect(editReview.diff.some((field) => field.field === 'attachments')).toBe(true);

    const pdfKey = (await db.forumAttachment.findUniqueOrThrow({ where: { id: pdf.id } })).storageKey;
    await approveSubmission(moderator, edit.id, { expectedRevision: edit.revision });
    expect(await db.forumAttachment.findUnique({ where: { id: pdf.id } })).toBeNull();
    expect(storedObjects.has(pdfKey)).toBe(false);
    const afterApprove = await getTopic(guest, topic.id);
    expect(afterApprove.attachments?.map((a) => a.id)).toEqual([image.id]);
    // Images are readable wherever the forum is (guests included).
    await expect(readForumAttachment(guest, image.id)).resolves.toMatchObject({ kind: 'IMAGE' });

    // A rejected edit discards proposed files and restores files marked for removal.
    const extra = await uploadTopicAttachment(author, topic.id, pdfBlob('ek'), 'Ek.pdf');
    await deleteTopicAttachment(author, topic.id, image.id);
    const extraKey = (await db.forumAttachment.findUniqueOrThrow({ where: { id: extra.id } })).storageKey;
    const rejectEdit = await pendingSubmission(topic.id);
    await rejectSubmission(moderator, rejectEdit.id, {
      expectedRevision: rejectEdit.revision,
      reason: 'Ek dosya konuyla ilgili değil, lütfen kaldır.',
    });
    expect(await db.forumAttachment.findUnique({ where: { id: extra.id } })).toBeNull();
    expect(storedObjects.has(extraKey)).toBe(false);
    expect(await db.forumAttachment.findUniqueOrThrow({ where: { id: image.id } })).toMatchObject({
      revisionState: 'LIVE',
      pendingSubmissionId: null,
    });
  });

  it('withdraws the edit review when a proposed file is removed again and enforces ownership and limits', async () => {
    const topic = await createTopic(author, {
      categoryId,
      title: 'Devre teorisi kaynakları',
      body: 'Elimdeki kaynak listesini paylaşıyorum, eklemek isteyen yazsın.',
    });
    await expect(uploadTopicAttachment(member, topic.id, pdfBlob(), 'x.pdf')).rejects.toMatchObject({ status: 404 });
    const sub = await pendingSubmission(topic.id);
    await approveSubmission(moderator, sub.id, { expectedRevision: sub.revision });

    const proposed = await uploadTopicAttachment(author, topic.id, pdfBlob('p'), 'Taslak.pdf');
    const edit = await pendingSubmission(topic.id);
    await deleteTopicAttachment(author, topic.id, proposed.id);
    expect(await db.moderationSubmission.findUniqueOrThrow({ where: { id: edit.id } })).toMatchObject({
      decision: 'WITHDRAWN',
    });
    expect(await db.moderationSubmission.count({ where: { topicId: topic.id, decision: 'PENDING' } })).toBe(0);

    // Rejected file types and oversized files never reach storage.
    await expect(
      uploadTopicAttachment(author, topic.id, new Blob([new TextEncoder().encode('MZ...')], { type: 'application/x-msdownload' }), 'virus.exe'),
    ).rejects.toMatchObject({ status: expect.any(Number) });
    await expect(
      uploadTopicAttachment(author, topic.id, new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'application/pdf' }), 'big.pdf'),
    ).rejects.toMatchObject({ code: 'FILE_TOO_LARGE', status: 413 });

    for (let i = 0; i < 5; i += 1) await uploadTopicAttachment(author, topic.id, pdfBlob(`n${i}`), `Not ${i}.pdf`);
    await expect(uploadTopicAttachment(author, topic.id, pdfBlob('6'), 'Fazla.pdf')).rejects.toMatchObject({
      code: 'ATTACHMENT_LIMIT',
      status: 409,
    });
  });

  it('publishes reply attachments with the reply and hides them with it', async () => {
    const topic = await createTopic(author, {
      categoryId,
      title: 'Statik ödev 3 çözümü',
      body: 'Ödev 3 için çözüm yollarını tartışalım, takıldığım yerler var.',
    });
    const sub = await pendingSubmission(topic.id);
    await approveSubmission(moderator, sub.id, { expectedRevision: sub.revision });

    const post = await createPost(member, topic.id, { body: 'Benim çözümüm fotoğrafta, 2. soruya bak.' });
    const image = await uploadPostAttachment(member, post.id, await pngBlob(), 'cozum.png');
    expect(image).toMatchObject({ kind: 'IMAGE', url: `/api/forum/attachments/${image.id}` });
    await expect(uploadPostAttachment(author, post.id, pdfBlob(), 'x.pdf')).rejects.toMatchObject({ status: 404 });

    const page = await listPosts(guest, topic.id);
    expect(page.items.find((item) => item.id === post.id)?.attachments?.map((a) => a.id)).toEqual([image.id]);
    await expect(readForumAttachment(guest, image.id)).resolves.toMatchObject({ kind: 'IMAGE' });

    await hidePost(moderator, post.id, { reason: 'Kişisel bilgi içeriyor, gizlendi.' });
    await expect(readForumAttachment(author, image.id)).rejects.toMatchObject({ status: 404 });
    await expect(readForumAttachment(guest, image.id)).rejects.toMatchObject({ status: 404 });
    await expect(readForumAttachment(member, image.id)).resolves.toBeTruthy();
    const hiddenPage = await listPosts(author, topic.id);
    expect(hiddenPage.items.find((item) => item.id === post.id)?.attachments ?? []).toEqual([]);
  });
});
