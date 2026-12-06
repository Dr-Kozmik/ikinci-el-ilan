import { listDeletionRequests } from '@/features/admin/deletion';
import { adminGet, queryOf } from '@/features/admin/route';

export const GET = adminGet('ADMIN', (actor, request) => listDeletionRequests(actor, queryOf(request)));
