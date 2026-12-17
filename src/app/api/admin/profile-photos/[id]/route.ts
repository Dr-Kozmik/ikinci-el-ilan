import { adminPost } from '@/features/admin/route';
import { reviewProfilePhoto } from '@/features/profiles/photos';
export const POST = adminPost<{ id: string }>('MODERATOR', (actor, body, { id }) => reviewProfilePhoto(actor, id, body));
