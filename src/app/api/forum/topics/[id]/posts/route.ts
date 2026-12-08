import { createPost, listPosts } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { requireForumViewer } from '@/features/forum/access';

type Ctx = { params: Promise<{ id: string }> };

export function GET(request: Request, ctx: Ctx) {
  return forumApi(async () =>
    listPosts(
      await requireForumViewer(request.headers),
      (await ctx.params).id,
      Object.fromEntries(new URL(request.url).searchParams) as never,
    ),
  );
}

export function POST(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const created = await createPost(actor, (await ctx.params).id, (await jsonBody(request)) as never);
    return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  });
}
