import { listAdminListings } from '@/features/admin/listings';
import { adminGet, queryOf } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor, request) => listAdminListings(actor, queryOf(request)));
