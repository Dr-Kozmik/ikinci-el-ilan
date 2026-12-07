import { moderateAdminListing } from '@/features/admin/listings';
import { adminPost } from '@/features/admin/route';
import type { ModerateListingInput } from '@/features/admin/contracts';

export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) =>
  moderateAdminListing(actor, id, body as ModerateListingInput),
);
