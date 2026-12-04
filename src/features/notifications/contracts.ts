import { z } from 'zod';
import type { NotificationType } from '@/generated/prisma/client';

export const notificationIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Geçersiz bildirim kimliği.');

export const notificationTypeSchema = z.enum(['MESSAGE', 'OFFER', 'SYSTEM']);

export const listNotificationsSchema = z.strictObject({
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(50))
    .default(20),
  cursor: z
    .string()
    .min(1)
    .max(512)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  type: notificationTypeSchema.optional(),
  unreadOnly: z
    .union([
      z.boolean(),
      z.enum(['true', 'false']).transform((v) => v === 'true'),
    ])
    .optional(),
});

export type ListNotificationsInput = z.input<typeof listNotificationsSchema>;

export type NotificationDTO = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPageDTO = {
  items: NotificationDTO[];
  nextCursor: string | null;
  unreadCount: number;
};

export type MarkAllNotificationsReadDTO = {
  updatedCount: number;
  readAt: string;
};
