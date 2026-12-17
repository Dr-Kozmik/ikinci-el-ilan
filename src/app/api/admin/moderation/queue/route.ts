import { listModerationQueue } from '@/features/admin/moderation-queue';
import { adminGet, queryOf } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor, request) => listModerationQueue(actor, queryOf(request)));
