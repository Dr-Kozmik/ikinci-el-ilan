import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { listBlocks } from '@/features/moderation/service';

export function GET() {
  return api(async () => listBlocks(await requireActor()));
}
