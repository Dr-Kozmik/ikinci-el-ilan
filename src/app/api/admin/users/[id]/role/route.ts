import { adminPost } from '@/features/admin/route';
import { changeUserRole } from '@/features/admin/users';

export const POST = adminPost<{ id: string }>('ADMIN', (actor, body, { id }) => changeUserRole(actor, id, body));
