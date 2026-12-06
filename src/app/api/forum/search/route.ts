import { searchForum } from '@/features/forum/search';
import { forumApi } from '@/features/forum/http';
import { requireActor } from '@/lib/permissions';

export function GET(request: Request) {
  return forumApi(async () =>
    searchForum(await requireActor(request.headers), Object.fromEntries(new URL(request.url).searchParams) as never),
  );
}
