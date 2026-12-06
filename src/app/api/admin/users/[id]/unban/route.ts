import { adminPost } from '@/features/admin/route';
import { unbanUser } from '@/features/admin/users';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => unbanUser(actor, id, body));
