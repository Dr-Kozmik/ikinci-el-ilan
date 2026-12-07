import { adminPost } from '@/features/admin/route';
import { reviewReport } from '@/features/moderation/service';

// Kept for existing clients; same behaviour as /api/admin/reports/[id].
export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => reviewReport(actor, id, body));
