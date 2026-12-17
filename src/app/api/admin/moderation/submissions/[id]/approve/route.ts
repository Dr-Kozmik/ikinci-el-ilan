import { approveSubmission } from '@/features/admin/moderation-queue';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) =>
  approveSubmission(actor, id, body),
);
