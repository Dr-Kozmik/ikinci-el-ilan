import { adminGet, queryOf } from '@/features/admin/route';
import { listPendingImages } from '@/features/admin/images';

export const GET = adminGet('MODERATOR', (actor, request) => listPendingImages(actor, queryOf(request)));
