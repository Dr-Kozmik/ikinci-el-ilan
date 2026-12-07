import { listAuditLog } from '@/features/admin/audit';
import { adminGet, queryOf } from '@/features/admin/route';

// Read-only on purpose: the audit log has no write, update, delete or export endpoint.
export const GET = adminGet('MODERATOR', (actor, request) => listAuditLog(actor, queryOf(request)));
