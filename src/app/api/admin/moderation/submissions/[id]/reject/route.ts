import { rejectSubmission } from '@/features/admin/moderation-queue';
import { adminPost } from '@/features/admin/route';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) =>
  rejectSubmission(actor, id, body),
);
