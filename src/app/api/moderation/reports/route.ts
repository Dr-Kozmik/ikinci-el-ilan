import { listAdminReports } from '@/features/admin/reports';
import { adminGet, queryOf } from '@/features/admin/route';

// Kept for existing clients; same authorization and payload as /api/admin/reports.
export const GET = adminGet('MODERATOR', (actor, request) => listAdminReports(actor, queryOf(request)));
