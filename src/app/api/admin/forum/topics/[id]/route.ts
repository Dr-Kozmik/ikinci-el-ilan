import { moderateForumTopic } from '@/features/admin/forum';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => moderateForumTopic(actor, id, body));
