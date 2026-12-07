import { deletePost, updatePost } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    return updatePost(actor, (await ctx.params).id, (await jsonBody(request)) as never);
  });
}

export function DELETE(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    return deletePost(await requireActor(request.headers), (await ctx.params).id);
  });
}
