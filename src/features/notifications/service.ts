import 'server-only';
import { z } from 'zod';
import type { NotificationType, Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { appendUserEvents } from '@/features/events/service';
import {
  listNotificationsSchema,
  notificationIdSchema,
  type ListNotificationsInput,
  type MarkAllNotificationsReadDTO,
  type NotificationDTO,
  type NotificationPageDTO,
} from './contracts';

const notificationCursorSchema = z.strictObject({
  scope: z.literal('notifications'),
  id: notificationIdSchema,
  date: z.iso.datetime({ precision: 3 }),
});

function encodeNotificationCursor(row: { id: string; createdAt: Date }): string {
  return Buffer.from(
    JSON.stringify({
      scope: 'notifications',
      id: row.id,
      date: row.createdAt.toISOString(),
    }),
  ).toString('base64url');
}

function decodeNotificationCursor(cursor: string | undefined) {
  if (cursor === undefined) return null;
  try {
    const buffer = Buffer.from(cursor, 'base64url');
    if (buffer.toString('base64url') === cursor) {
      const value = notificationCursorSchema.parse(JSON.parse(buffer.toString('utf8')));
      return { id: value.id, createdAt: new Date(value.date) };
    }
  } catch {
    // Malformed cursors share one public error.
  }
  throw new AppError('INVALID_CURSOR', 'Sayfalama bilgisi geçersiz.', 400);
}

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  body: true,
  href: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

export function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    href: row.href,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type CreateNotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
};

function sanitizeInternalHref(href: string): string {
  if (href.startsWith('/') && !href.startsWith('//') && !href.includes('\\')) {
    return href;
  }
  return '/bildirimler';
}

/**
 * Persists a Notification row inside the caller's transaction.
 * The caller should emit the corresponding `notification.created` UserEvent
 * in the same transaction (via appendUserEvents) to preserve deadlock-free
 * UserEventCounter lock ordering when multiple users receive events.
 */
export async function createNotificationRecord(
  tx: Prisma.TransactionClient,
  input: CreateNotificationInput,
): Promise<NotificationDTO> {
  const row = await tx.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title.trim().slice(0, 140),
      body: input.body.trim().slice(0, 280),
      href: sanitizeInternalHref(input.href),
    },
    select: notificationSelect,
  });
  return toNotificationDTO(row);
}

/**
 * Convenience helper for creating a notification and immediately appending
 * its `notification.created` UserEvent in the same transaction.
 */
export async function createNotification(
  tx: Prisma.TransactionClient,
  input: CreateNotificationInput,
): Promise<NotificationDTO> {
  const notification = await createNotificationRecord(tx, input);
  await appendUserEvents(tx, [
    {
      userId: input.userId,
      type: 'notification.created',
      payload: { notification },
    },
  ]);
  return notification;
}

export async function listNotifications(
  actor: Actor,
  input: ListNotificationsInput = {},
): Promise<NotificationPageDTO> {
  const { limit, cursor, type, unreadOnly } = listNotificationsSchema.parse(input);
  const boundary = decodeNotificationCursor(cursor);

  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: {
        userId: actor.userId,
        type,
        readAt: unreadOnly ? null : undefined,
        OR: boundary
          ? [
              { createdAt: { lt: boundary.createdAt } },
              { createdAt: boundary.createdAt, id: { lt: boundary.id } },
            ]
          : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: notificationSelect,
    }),
    db.notification.count({
      where: { userId: actor.userId, readAt: null },
    }),
  ]);

  const page = rows.slice(0, limit);
  return {
    items: page.map(toNotificationDTO),
    nextCursor: rows.length > limit ? encodeNotificationCursor(page[page.length - 1]) : null,
    unreadCount,
  };
}

export async function markNotificationRead(actor: Actor, id: string): Promise<NotificationDTO> {
  const notificationId = notificationIdSchema.parse(id);

  return db.$transaction(async (tx) => {
    const existing = await tx.notification.findFirst({
      where: { id: notificationId, userId: actor.userId },
      select: notificationSelect,
    });
    assert(existing, 'NOTIFICATION_NOT_FOUND', 'Bildirim bulunamadı.', 404);

    if (existing.readAt !== null) {
      return toNotificationDTO(existing);
    }

    const readAt = new Date();
    const updated = await tx.notification.update({
      where: { id: existing.id },
      data: { readAt },
      select: notificationSelect,
    });

    await appendUserEvents(tx, [
      {
        userId: actor.userId,
        type: 'notification.read',
        payload: {
          notificationId: updated.id,
          readAt: readAt.toISOString(),
        },
      },
    ]);

    return toNotificationDTO(updated);
  });
}

export async function markAllNotificationsRead(actor: Actor): Promise<MarkAllNotificationsReadDTO> {
  return db.$transaction(async (tx) => {
    const readAt = new Date();
    const result = await tx.notification.updateMany({
      where: { userId: actor.userId, readAt: null },
      data: { readAt },
    });

    if (result.count > 0) {
      await appendUserEvents(tx, [
        {
          userId: actor.userId,
          type: 'notification.read',
          payload: {
            all: true,
            readAt: readAt.toISOString(),
          },
        },
      ]);
    }

    return {
      updatedCount: result.count,
      readAt: readAt.toISOString(),
    };
  });
}

export const markAllRead = markAllNotificationsRead;
