import 'server-only';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { realtimeIdSchema } from './contracts';

const scopedCursorSchema = z.strictObject({
  scope: z.enum(['conversations', 'messages']),
  id: realtimeIdSchema,
  date: z.iso.datetime({ precision: 3 }),
});

type RealtimeCursorScope = z.infer<typeof scopedCursorSchema>['scope'];

export function encodeRealtimeCursor(
  scope: RealtimeCursorScope,
  row: { id: string; date: Date },
): string {
  return Buffer.from(
    JSON.stringify({
      scope,
      id: row.id,
      date: row.date.toISOString(),
    }),
  ).toString('base64url');
}

export function decodeRealtimeCursor(
  cursor: string | undefined,
  scope: RealtimeCursorScope,
): { id: string; date: Date } | null {
  if (cursor === undefined) return null;
  try {
    const buffer = Buffer.from(cursor, 'base64url');
    if (buffer.toString('base64url') === cursor) {
      const value = scopedCursorSchema.parse(JSON.parse(buffer.toString('utf8')));
      if (value.scope === scope) {
        return { id: value.id, date: new Date(value.date) };
      }
    }
  } catch {
    // Malformed cursors share one public error.
  }
  throw new AppError('INVALID_CURSOR', 'Sayfalama bilgisi geçersiz.', 400);
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

export function resolveCampusDisplayName(
  profile: { universityId: string; displayName: string } | null | undefined,
  universityId: string,
): string {
  if (profile && profile.universityId === universityId && profile.displayName.trim().length > 0) {
    return profile.displayName;
  }
  return 'Kampüs üyesi';
}

export function formatTryFromKurus(amountKurus: number): string {
  const lira = Math.floor(amountKurus / 100);
  const kurus = amountKurus % 100;
  const formattedLira = lira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (kurus === 0) return `${formattedLira} TL`;
  return `${formattedLira},${kurus.toString().padStart(2, '0')} TL`;
}

export async function getBlockStatus(
  tx: Prisma.TransactionClient,
  userA: string,
  userB: string,
): Promise<{ isBlocked: boolean; blockedByA: boolean; blockedByB: boolean }> {
  const rows = await tx.block.findMany({
    where: {
      OR: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    },
    select: { blockerId: true, blockedId: true },
  });
  const blockedByA = rows.some((row) => row.blockerId === userA && row.blockedId === userB);
  const blockedByB = rows.some((row) => row.blockerId === userB && row.blockedId === userA);
  return {
    isBlocked: blockedByA || blockedByB,
    blockedByA,
    blockedByB,
  };
}

export async function assertNotBlocked(
  tx: Prisma.TransactionClient,
  userA: string,
  userB: string,
): Promise<void> {
  const status = await getBlockStatus(tx, userA, userB);
  assert(!status.isBlocked, 'USER_BLOCKED', 'Engelleme nedeniyle bu işlem yapılamıyor.', 403);
}

export const memberConversationSelect = {
  id: true,
  listingId: true,
  buyerId: true,
  updatedAt: true,
  listing: {
    select: {
      id: true,
      universityId: true,
      sellerId: true,
      title: true,
      priceKurus: true,
      priceMode: true,
      status: true,
      moderationStatus: true,
      acceptedOfferId: true,
      images: {
        where: {
          moderationStatus: 'APPROVED' as const,
          revisionState: { in: ['LIVE' as const, 'PROPOSED_DELETE' as const] },
        },
        orderBy: { order: 'asc' as const },
        take: 1,
        select: { id: true },
      },
      seller: {
        select: {
          id: true,
          profile: { select: { universityId: true, displayName: true, avatar: true } },
        },
      },
    },
  },
  buyer: {
    select: {
      id: true,
      profile: { select: { universityId: true, displayName: true, avatar: true } },
    },
  },
  members: {
    select: {
      userId: true,
      lastReadMessageId: true,
      clearedAt: true,
      hiddenAt: true,
      lastReadMessage: { select: { id: true, createdAt: true } },
    },
  },
} satisfies Prisma.ConversationSelect;

/**
 * "Sohbeti sil" (ADR-019): messages a member cleared stay in the database (the other member and report-bound
 * moderation still read them) but are filtered out of that member's reads.
 */
export function visibleMessagesWhere(clearedAt: Date | null | undefined): Prisma.MessageWhereInput {
  return clearedAt ? { createdAt: { gt: clearedAt } } : {};
}

/**
 * Offers a member still sees after clearing: those created later plus open ones (PENDING / ACCEPTED), because
 * they carry actions (accept, cancel, handover) that must stay reachable.
 */
export function visibleOffersWhere(clearedAt: Date | null | undefined): Prisma.OfferWhereInput {
  return clearedAt
    ? { OR: [{ createdAt: { gt: clearedAt } }, { status: { in: ['PENDING', 'ACCEPTED'] } }] }
    : {};
}

/** A new message or request brings a conversation back to the inbox of every member who deleted it. */
export async function unhideConversation(tx: Prisma.TransactionClient, conversationId: string): Promise<void> {
  await tx.conversationMember.updateMany({
    where: { conversationId, hiddenAt: { not: null } },
    data: { hiddenAt: null },
  });
}

export type MemberConversationRow = Prisma.ConversationGetPayload<{
  select: typeof memberConversationSelect;
}>;

/**
 * Loads a conversation ONLY if it belongs to the actor's campus and actor is a member.
 * Always throws 404 (never 403) to avoid disclosing existence to non-members.
 */
export async function requireMemberConversation(
  tx: Prisma.TransactionClient,
  actor: Actor,
  conversationId: string,
): Promise<{
  conversation: MemberConversationRow;
  otherUserId: string;
  otherDisplayName: string;
  otherAvatar: string;
  actorMember: MemberConversationRow['members'][number];
}> {
  const conversation = await tx.conversation.findFirst({
    where: {
      id: conversationId,
      listing: { universityId: actor.universityId },
      members: { some: { userId: actor.userId } },
    },
    select: memberConversationSelect,
  });

  assert(conversation, 'CONVERSATION_NOT_FOUND', 'Sohbet bulunamadı.', 404);

  const actorMember = conversation.members.find((m) => m.userId === actor.userId);
  assert(actorMember, 'CONVERSATION_NOT_FOUND', 'Sohbet bulunamadı.', 404);

  const isBuyer = conversation.buyerId === actor.userId;
  const otherUserId = isBuyer ? conversation.listing.sellerId : conversation.buyerId;
  const otherProfile = isBuyer
    ? conversation.listing.seller.profile
    : conversation.buyer.profile;

  return {
    conversation,
    otherUserId,
    otherDisplayName: resolveCampusDisplayName(otherProfile, actor.universityId),
    otherAvatar: otherProfile?.avatar ?? 'CAT',
    actorMember,
  };
}
