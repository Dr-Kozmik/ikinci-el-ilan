import { adminGet, queryOf } from '@/features/admin/route';
import { listAdminUsers } from '@/features/admin/users';

export const GET = adminGet('MODERATOR', (actor, request) => listAdminUsers(actor, queryOf(request)));
