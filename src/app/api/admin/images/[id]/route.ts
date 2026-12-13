import { adminPost } from '@/features/admin/route';
import { reviewListingImage } from '@/features/admin/images';
import type { ReviewImageInput } from '@/features/admin/contracts';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) =>
  reviewListingImage(actor, id, body as ReviewImageInput),
);
