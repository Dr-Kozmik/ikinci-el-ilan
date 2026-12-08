import { createCategory, listCategories } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { requireForumViewer } from '@/features/forum/access';
import { checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function GET(request: Request) {
  return forumApi(async () => listCategories(await requireForumViewer(request.headers)));
}

export function POST(request: Request) {
  return forumApi(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const created = await createCategory(actor, (await jsonBody(request)) as never);
    return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  });
}
