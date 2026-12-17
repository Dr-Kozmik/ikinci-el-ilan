import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { notBannedUserWhere } from '@/features/auth/ban';
import type { PendingUserEvent } from '@/features/events/service';
import { createNotificationRecord } from '@/features/notifications/service';

export type StaffModerationNotificationInput = {
  universityId: string;
  excludeUserId?: string;
  title: string;
  body: string;
  href: string;
};

/**
 * Creates MODERATION notifications for every active (non-banned) MODERATOR and ADMIN of the campus,
 * returning the matching PendingUserEvents so callers append all events in one deadlock-free call.
 */
export async function prepareStaffModerationNotifications(
  tx: Prisma.TransactionClient,
  input: StaffModerationNotificationInput,
): Promise<PendingUserEvent[]> {
  const staff = await tx.user.findMany({
    where: {
      role: { in: ['MODERATOR', 'ADMIN'] },
      ...notBannedUserWhere(),
      profile: { universityId: input.universityId, emailVerifiedAt: { not: null } },
      ...(input.excludeUserId ? { id: { not: input.excludeUserId } } : {}),
    },
    select: { id: true },
  });

  const events: PendingUserEvent[] = [];
  for (const member of staff) {
    const notification = await createNotificationRecord(tx, {
      userId: member.id,
      type: 'MODERATION',
      title: input.title,
      body: input.body,
      href: input.href,
    });
    events.push({
      userId: member.id,
      type: 'notification.created',
      payload: { notification },
    });
  }
  return events;
}
