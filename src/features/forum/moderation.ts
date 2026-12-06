/* eslint-disable @typescript-eslint/no-unused-vars -- signature-only stubs; Paket B replaces them */
import 'server-only';
import { AppError } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import type { ForumModerationResultDTO, ManageCategoryInput, ModerationReasonInput } from './contracts';

/**
 * Forum moderation entry points (ADR-010/011). Signatures are the contract between Paket B (implements)
 * and Paket C (calls from /api/admin/forum/**). Paket A ships stubs only.
 *
 * Contract every implementation must satisfy:
 *  - `actor.role` MODERATOR or ADMIN (use `assertModerator` / `assertAdmin` from '@/lib/permissions'),
 *    topic/post must belong to `actor.universityId`; foreign campus -> 404.
 *  - `input` is validated with the zod schemas in ./contracts (`moderationReasonSchema`, `pinTopicSchema`,
 *    `manageCategorySchema`); reason is mandatory.
 *  - One `db.$transaction`: state change + `writeAudit(tx, ...)` ('@/lib/audit') + a `ModerationAction`
 *    when the call came from a report + a SYSTEM notification to the content author.
 *  - Invalid transition (e.g. hiding an already hidden topic) -> 409 with a Turkish message.
 */

function notImplemented(name: string): never {
  throw new AppError('NOT_IMPLEMENTED', `forum moderation: ${name} is not implemented yet.`, 501);
}

/** OPEN|LOCKED -> HIDDEN. Audit action HIDE_TOPIC. MODERATOR+. */
export async function hideTopic(
  _actor: Actor,
  _topicId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('hideTopic');
}

/** HIDDEN -> OPEN. Audit RESTORE_CONTENT. MODERATOR+. */
export async function restoreTopic(
  _actor: Actor,
  _topicId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('restoreTopic');
}

/** OPEN -> LOCKED. Audit LOCK_TOPIC. MODERATOR+. */
export async function lockTopic(
  _actor: Actor,
  _topicId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('lockTopic');
}

/** LOCKED -> OPEN. Audit UNLOCK_TOPIC. MODERATOR+. */
export async function unlockTopic(
  _actor: Actor,
  _topicId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('unlockTopic');
}

/** Sets `pinned`. Audit PIN_TOPIC (meta.pinned). MODERATOR+. `input` follows `pinTopicSchema`. */
export async function pinTopic(
  _actor: Actor,
  _topicId: string,
  _input: { pinned: boolean; reason: string },
): Promise<ForumModerationResultDTO> {
  return notImplemented('pinTopic');
}

/** VISIBLE -> HIDDEN. Audit HIDE_POST. MODERATOR+. */
export async function hidePost(
  _actor: Actor,
  _postId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('hidePost');
}

/** HIDDEN -> VISIBLE. Audit RESTORE_CONTENT. MODERATOR+. */
export async function restorePost(
  _actor: Actor,
  _postId: string,
  _input: ModerationReasonInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('restorePost');
}

/** Create/update/archive/unarchive a category (`manageCategorySchema`). Audit MANAGE_CATEGORY. ADMIN only. */
export async function manageCategory(
  _actor: Actor,
  _input: ManageCategoryInput,
): Promise<ForumModerationResultDTO> {
  return notImplemented('manageCategory');
}
