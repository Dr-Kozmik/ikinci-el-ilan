import { listAdminForumTopics } from '@/features/admin/forum';
import { adminGet, queryOf } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor, request) => listAdminForumTopics(actor, queryOf(request)));
