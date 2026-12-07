import { adminPost } from '@/features/admin/route';
import { banUser } from '@/features/admin/users';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => banUser(actor, id, body));
