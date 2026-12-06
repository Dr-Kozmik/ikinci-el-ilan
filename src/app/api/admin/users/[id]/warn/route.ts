import { adminPost } from '@/features/admin/route';
import { warnUser } from '@/features/admin/users';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => warnUser(actor, id, body));
