import { listAdminForumCategories, manageForumCategory } from '@/features/admin/forum';
import { adminGet, adminPost } from '@/features/admin/route';

export const GET = adminGet('ADMIN', (actor) => listAdminForumCategories(actor));
export const POST = adminPost('ADMIN', (actor, body) => manageForumCategory(actor, body));
