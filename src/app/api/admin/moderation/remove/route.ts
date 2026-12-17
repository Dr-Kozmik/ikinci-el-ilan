import { removeContent } from '@/features/admin/moderation-queue';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost('MODERATOR', (actor, body) => removeContent(actor, body));
