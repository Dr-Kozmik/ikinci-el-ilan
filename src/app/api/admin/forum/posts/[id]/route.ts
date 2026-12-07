import { moderateForumPost } from '@/features/admin/forum';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => moderateForumPost(actor, id, body));
