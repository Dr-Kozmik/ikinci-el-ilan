import { getAdminStats } from '@/features/admin/stats';
import { adminGet } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor) => getAdminStats(actor));
