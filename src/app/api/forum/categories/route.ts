import { listCategories } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { requireActor } from '@/lib/permissions';

export function GET(request: Request) {
  return forumApi(async () => listCategories(await requireActor(request.headers)));
}
