import { db } from '@/lib/db';
import { getOptionalActor, isModerator } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export type HeaderStatusResponse = {
  authenticated: boolean;
  unreadNotifications: number;
  unreadMessages: number;
  isStaff: boolean;
  displayName: string | null;
};

const GUEST_STATUS: HeaderStatusResponse = {
  authenticated: false,
  unreadNotifications: 0,
  unreadMessages: 0,
  isStaff: false,
  displayName: null,
};

const RESPONSE_HEADERS = {
  'Cache-Control': 'private, no-store',
};

export async function GET(request: Request): Promise<Response> {
  const actor = await getOptionalActor(request.headers);
  if (!actor) {
    return Response.json(GUEST_STATUS, { status: 200, headers: RESPONSE_HEADERS });
  }

  const [unreadNotifications, unreadMessageRows] = await Promise.all([
    db.notification.count({
      where: {
        userId: actor.userId,
        readAt: null,
      },
    }),
    db.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count
      FROM "ConversationMember" cm
      INNER JOIN "Conversation" c ON c."id" = cm."conversationId"
      INNER JOIN "Listing" l ON l."id" = c."listingId"
      INNER JOIN "Message" m ON m."conversationId" = cm."conversationId"
      LEFT JOIN "Message" lr
        ON lr."id" = cm."lastReadMessageId"
       AND lr."conversationId" = cm."conversationId"
      WHERE cm."userId" = ${actor.userId}
        AND l."universityId" = ${actor.universityId}
        AND m."senderId" <> ${actor.userId}
        AND (cm."clearedAt" IS NULL OR m."createdAt" > cm."clearedAt")
        AND (
          lr."id" IS NULL
          OR m."createdAt" > lr."createdAt"
          OR (m."createdAt" = lr."createdAt" AND m."id" > lr."id")
        )
    `,
  ]);

  const unreadMessages = Number(unreadMessageRows[0]?.count ?? 0);

  const payload: HeaderStatusResponse = {
    authenticated: true,
    unreadNotifications,
    unreadMessages,
    isStaff: isModerator(actor),
    displayName: actor.displayName,
  };

  return Response.json(payload, { status: 200, headers: RESPONSE_HEADERS });
}
