import { adminPost } from '@/features/admin/route';
import { reviewReport } from '@/features/moderation/service';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => reviewReport(actor, id, body));
