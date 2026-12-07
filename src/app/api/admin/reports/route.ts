import { listAdminReports } from '@/features/admin/reports';
import { adminGet, queryOf } from '@/features/admin/route';

export const GET = adminGet('MODERATOR', (actor, request) => listAdminReports(actor, queryOf(request)));
