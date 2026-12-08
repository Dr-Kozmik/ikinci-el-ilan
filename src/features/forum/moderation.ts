import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit, type AuditAction } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertAdmin, assertModerator, type Actor } from '@/lib/permissions';
import {
  RESERVED_CATEGORY_SLUGS,
  forumIdSchema,
  isReservedCategorySlug,
  manageCategorySchema,
  moderationReasonSchema,
  pinTopicSchema,
  type ForumModerationResultDTO,
  type ForumPostStatusValue,
  type ForumTopicStatusValue,
  type ManageCategoryInput,
  type ModerationReasonInput,
} from './contracts';
import { notifyModeration } from './notifications';

/**
 * Forum moderation entry points (ADR-010/011). Paket C calls them from /api/admin/forum/** and from the
 * report review flow.
 *
 * Every function: checks the role (`assertModerator` / `assertAdmin`), scopes by `actor.universityId`
 * (foreign campus -> 404), validates the mandatory reason, and runs ONE transaction with the conditional
 * state change, the `AuditLog` row and (for content moderation) a SYSTEM notification to the author.
 * An invalid transition (for example hiding hidden content) answers 409 with a Turkish message.
 *
 * `options.reportId` is for the report review flow: when given, the report must belong to the actor's campus and
 * point at this very topic/post, and a `ModerationAction` row is written in the same transaction. Callers must
 * not write a second `ModerationAction` for the same step.
 */

export type ForumModerationOptions = { reportId?: string };

type ActionType = 'HIDE_TOPIC' | 'LOCK_TOPIC' | 'UNLOCK_TOPIC' | 'PIN_TOPIC' | 'HIDE_POST' | 'RESTORE_CONTENT';

function parseId(value: string, what: 'topic' | 'post' | 'category'): string {
  const parsed = forumIdSchema.safeParse(value);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
}

function notFound(what: 'topic' | 'post' | 'category'): AppError {
  const text = { topic: 'Konu bulunamadı.', post: 'Yanıt bulunamadı.', category: 'Kategori bulunamadı.' }[what];
  return new AppError('NOT_FOUND', text, 404);
}

function invalidTransition(message: string): AppError {
  return new AppError('INVALID_TRANSITION', message, 409);
}

async function recordReportAction(
  tx: Prisma.TransactionClient,
  actor: Actor,
  options: ForumModerationOptions | undefined,
  target: { topicId?: string; postId?: string },
  action: ActionType,
  reason: string,
) {
  if (!options?.reportId) return;
  const report = await tx.report.findFirst({
    where: { id: options.reportId, universityId: actor.universityId, ...target },
    select: { id: true },
  });
  if (!report) throw new AppError('NOT_FOUND', 'Bildirim bulunamadı.', 404);
  await tx.moderationAction.create({ data: { moderatorId: actor.userId, reportId: report.id, action, reason } });
}

type TopicStep = {
  from: readonly ForumTopicStatusValue[];
  to: ForumTopicStatusValue;
  action: AuditAction & ActionType;
  conflict: string;
  headline: string;
  extra?: Prisma.ForumTopicUpdateManyMutationInput;
};

async function stepTopic(
  actor: Actor,
  topicId: string,
  input: ModerationReasonInput,
  step: TopicStep,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const id = parseId(topicId, 'topic');
  const { reason } = moderationReasonSchema.parse(input);
  return db.$transaction(async (tx) => {
    const topic = await tx.forumTopic.findFirst({
      where: { id, universityId: actor.universityId },
      select: { id: true, status: true, authorId: true },
    });
    if (!topic) throw notFound('topic');
    const { count } = await tx.forumTopic.updateMany({
      where: { id, universityId: actor.universityId, status: { in: [...step.from] } },
      data: { status: step.to, ...step.extra },
    });
    if (count === 0) throw invalidTransition(step.conflict);
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: step.action,
      targetType: 'FORUM_TOPIC',
      targetId: id,
      reason,
      meta: { from: topic.status, to: step.to },
    });
    await recordReportAction(tx, actor, options, { topicId: id }, step.action, reason);
    await notifyModeration(tx, {
      userId: topic.authorId,
      actorId: actor.userId,
      headline: step.headline,
      reason,
      href: `/forum/konu/${id}`,
    });
    return { id, status: step.to };
  });
}

/** OPEN|LOCKED -> HIDDEN. Audit HIDE_TOPIC. MODERATOR+. */
export async function hideTopic(
  actor: Actor,
  topicId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepTopic(
    actor,
    topicId,
    input,
    {
      from: ['OPEN', 'LOCKED'],
      to: 'HIDDEN',
      action: 'HIDE_TOPIC',
      conflict: 'Bu konu zaten gizli veya silinmiş.',
      headline: 'Konun moderatörler tarafından gizlendi',
      extra: { pinned: false },
    },
    options,
  );
}

/** HIDDEN -> OPEN. Audit RESTORE_CONTENT. MODERATOR+. */
export async function restoreTopic(
  actor: Actor,
  topicId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepTopic(
    actor,
    topicId,
    input,
    {
      from: ['HIDDEN'],
      to: 'OPEN',
      action: 'RESTORE_CONTENT',
      conflict: 'Yalnızca gizlenmiş konular geri alınabilir.',
      headline: 'Konun yeniden yayında',
    },
    options,
  );
}

/** OPEN -> LOCKED. Audit LOCK_TOPIC. MODERATOR+. */
export async function lockTopic(
  actor: Actor,
  topicId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepTopic(
    actor,
    topicId,
    input,
    {
      from: ['OPEN'],
      to: 'LOCKED',
      action: 'LOCK_TOPIC',
      conflict: 'Yalnızca açık konular kilitlenebilir.',
      headline: 'Konun yanıtlara kapatıldı',
    },
    options,
  );
}

/** LOCKED -> OPEN. Audit UNLOCK_TOPIC. MODERATOR+. */
export async function unlockTopic(
  actor: Actor,
  topicId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepTopic(
    actor,
    topicId,
    input,
    {
      from: ['LOCKED'],
      to: 'OPEN',
      action: 'UNLOCK_TOPIC',
      conflict: 'Yalnızca kilitli konuların kilidi açılabilir.',
      headline: 'Konun yeniden yanıtlara açıldı',
    },
    options,
  );
}

/** Sets `pinned` (open or locked topics only). Audit PIN_TOPIC (meta.pinned). MODERATOR+. */
export async function pinTopic(
  actor: Actor,
  topicId: string,
  input: { pinned: boolean; reason: string },
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const id = parseId(topicId, 'topic');
  const { pinned, reason } = pinTopicSchema.parse(input);
  return db.$transaction(async (tx) => {
    const topic = await tx.forumTopic.findFirst({
      where: { id, universityId: actor.universityId },
      select: { status: true, pinned: true },
    });
    if (!topic) throw notFound('topic');
    const { count } = await tx.forumTopic.updateMany({
      where: { id, universityId: actor.universityId, status: { in: ['OPEN', 'LOCKED'] }, pinned: !pinned },
      data: { pinned },
    });
    if (count === 0) {
      throw invalidTransition(
        topic.status === 'OPEN' || topic.status === 'LOCKED'
          ? pinned ? 'Konu zaten sabitlenmiş.' : 'Konu zaten sabit değil.'
          : 'Gizli veya silinmiş konular sabitlenemez.',
      );
    }
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'PIN_TOPIC',
      targetType: 'FORUM_TOPIC',
      targetId: id,
      reason,
      meta: { pinned },
    });
    await recordReportAction(tx, actor, options, { topicId: id }, 'PIN_TOPIC', reason);
    return { id, status: topic.status };
  });
}

async function stepPost(
  actor: Actor,
  postId: string,
  input: ModerationReasonInput,
  step: {
    from: ForumPostStatusValue;
    to: ForumPostStatusValue;
    action: 'HIDE_POST' | 'RESTORE_CONTENT';
    conflict: string;
    headline: string;
  },
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const id = parseId(postId, 'post');
  const { reason } = moderationReasonSchema.parse(input);
  return db.$transaction(async (tx) => {
    const post = await tx.forumPost.findFirst({
      where: { id, topic: { universityId: actor.universityId } },
      select: { id: true, status: true, authorId: true, topicId: true },
    });
    if (!post) throw notFound('post');
    const { count } = await tx.forumPost.updateMany({
      where: { id, status: step.from },
      data: { status: step.to },
    });
    if (count === 0) throw invalidTransition(step.conflict);
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: step.action,
      targetType: 'FORUM_POST',
      targetId: id,
      reason,
      meta: { from: post.status, to: step.to, topicId: post.topicId },
    });
    await recordReportAction(tx, actor, options, { postId: id }, step.action, reason);
    await notifyModeration(tx, {
      userId: post.authorId,
      actorId: actor.userId,
      headline: step.headline,
      reason,
      href: `/forum/konu/${post.topicId}#yanit-${id}`,
    });
    return { id, status: step.to };
  });
}

/** VISIBLE -> HIDDEN. Audit HIDE_POST. MODERATOR+. */
export async function hidePost(
  actor: Actor,
  postId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepPost(
    actor,
    postId,
    input,
    {
      from: 'VISIBLE',
      to: 'HIDDEN',
      action: 'HIDE_POST',
      conflict: 'Bu yanıt zaten gizli veya silinmiş.',
      headline: 'Yanıtın moderatörler tarafından gizlendi',
    },
    options,
  );
}

/** HIDDEN -> VISIBLE. Audit RESTORE_CONTENT. MODERATOR+. */
export async function restorePost(
  actor: Actor,
  postId: string,
  input: ModerationReasonInput,
  options?: ForumModerationOptions,
): Promise<ForumModerationResultDTO> {
  return stepPost(
    actor,
    postId,
    input,
    {
      from: 'HIDDEN',
      to: 'VISIBLE',
      action: 'RESTORE_CONTENT',
      conflict: 'Yalnızca gizlenmiş yanıtlar geri alınabilir.',
      headline: 'Yanıtın yeniden yayında',
    },
    options,
  );
}

export { RESERVED_CATEGORY_SLUGS };

/**
 * Create/update/archive/unarchive a category (`manageCategorySchema`). Audit MANAGE_CATEGORY.
 * update/archive/unarchive: MODERATOR+ (members create categories themselves via `createCategory`, so moderators
 * rename and archive them). Admin `create` (explicit slug/sortOrder) stays ADMIN only.
 * Archiving keeps the category and its topics readable; only new topics are refused (createTopic: CATEGORY_ARCHIVED).
 */
export async function manageCategory(actor: Actor, input: ManageCategoryInput): Promise<ForumModerationResultDTO> {
  assertModerator(actor);
  const data = manageCategorySchema.parse(input);
  if (data.action === 'create') assertAdmin(actor);
  if (data.action === 'create' && isReservedCategorySlug(data.slug)) {
    throw new AppError('SLUG_RESERVED', 'Bu kategori adresi kullanılamaz.', 409);
  }
  try {
    return await db.$transaction(async (tx) => {
      let id: string;
      let status: 'ACTIVE' | 'ARCHIVED';
      let meta: Record<string, string | number | null>;
      if (data.action === 'create') {
        const row = await tx.forumCategory.create({
          data: {
            universityId: actor.universityId,
            slug: data.slug,
            name: data.name,
            description: data.description,
            sortOrder: data.sortOrder,
          },
          select: { id: true },
        });
        id = row.id;
        status = 'ACTIVE';
        meta = { change: 'create', slug: data.slug, name: data.name };
      } else {
        id = parseId(data.id, 'category');
        const existing = await tx.forumCategory.findFirst({
          where: { id, universityId: actor.universityId },
          select: { archivedAt: true },
        });
        if (!existing) throw notFound('category');
        if (data.action === 'update') {
          await tx.forumCategory.update({
            where: { id },
            data: {
              ...(data.name === undefined ? {} : { name: data.name }),
              ...(data.description === undefined ? {} : { description: data.description }),
              ...(data.sortOrder === undefined ? {} : { sortOrder: data.sortOrder }),
            },
          });
          status = existing.archivedAt ? 'ARCHIVED' : 'ACTIVE';
          meta = { change: 'update' };
        } else if (data.action === 'archive') {
          if (existing.archivedAt) throw invalidTransition('Kategori zaten arşivlenmiş.');
          await tx.forumCategory.update({ where: { id }, data: { archivedAt: new Date() } });
          status = 'ARCHIVED';
          meta = { change: 'archive' };
        } else {
          if (!existing.archivedAt) throw invalidTransition('Kategori arşivlenmemiş.');
          await tx.forumCategory.update({ where: { id }, data: { archivedAt: null } });
          status = 'ACTIVE';
          meta = { change: 'unarchive' };
        }
      }
      await writeAudit(tx, {
        universityId: actor.universityId,
        actorId: actor.userId,
        action: 'MANAGE_CATEGORY',
        targetType: 'FORUM_CATEGORY',
        targetId: id,
        reason: data.reason,
        meta,
      });
      return { id, status };
    });
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 'P2002') {
      throw new AppError('SLUG_TAKEN', 'Bu kategori adresi zaten kullanılıyor.', 409);
    }
    throw error;
  }
}
