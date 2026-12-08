import { deleteTopic, getTopic, updateTopic } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { requireForumViewer } from '@/features/forum/access';

type Ctx = { params: Promise<{ id: string }> };

export function GET(request: Request, ctx: Ctx) {
  return forumApi(async () => getTopic(await requireForumViewer(request.headers), (await ctx.params).id));
}

export function PATCH(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    return updateTopic(actor, (await ctx.params).id, (await jsonBody(request)) as never);
  });
}

export function DELETE(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    return deleteTopic(await requireActor(request.headers), (await ctx.params).id);
  });
}
