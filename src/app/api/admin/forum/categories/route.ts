import { listAdminForumCategories, manageForumCategory } from '@/features/admin/forum';
import { adminGet, adminPost } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor) => listAdminForumCategories(actor));
export const POST = adminPost('MODERATOR', (actor, body) => manageForumCategory(actor, body));
