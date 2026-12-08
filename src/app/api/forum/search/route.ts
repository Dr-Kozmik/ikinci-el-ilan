import { searchForum } from '@/features/forum/search';
import { forumApi } from '@/features/forum/http';
import { requireForumViewer } from '@/features/forum/access';

export function GET(request: Request) {
  return forumApi(async () =>
    searchForum(await requireForumViewer(request.headers), Object.fromEntries(new URL(request.url).searchParams) as never),
  );
}
