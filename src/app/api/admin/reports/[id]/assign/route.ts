import { assignReport } from '@/features/admin/reports';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => assignReport(actor, id, body));
