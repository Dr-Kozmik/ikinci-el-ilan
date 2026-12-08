import { listCategories } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { requireForumViewer } from '@/features/forum/access';

export function GET(request: Request) {
  return forumApi(async () => listCategories(await requireForumViewer(request.headers)));
}
