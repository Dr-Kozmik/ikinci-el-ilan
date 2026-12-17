import { getModerationSubmission } from '@/features/admin/moderation-queue';
import { api } from '@/lib/http';
import { requireModerator } from '@/lib/permissions';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => getModerationSubmission(await requireModerator(), (await context.params).id));
}
