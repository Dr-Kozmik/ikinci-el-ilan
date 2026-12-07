import { resolveDeletionRequest } from '@/features/admin/deletion';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('ADMIN', (actor, body, { id }) => resolveDeletionRequest(actor, id, body));
