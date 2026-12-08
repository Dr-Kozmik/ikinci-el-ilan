import { createTopic, listTopics } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { requireForumViewer } from '@/features/forum/access';

export function GET(request: Request) {
  return forumApi(async () =>
    listTopics(await requireForumViewer(request.headers), Object.fromEntries(new URL(request.url).searchParams) as never),
  );
}

export function POST(request: Request) {
  return forumApi(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const created = await createTopic(actor, (await jsonBody(request)) as never);
    return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  });
}
