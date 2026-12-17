import { submitTopic } from '@/features/forum/service';
import { forumApi } from '@/features/forum/http';
import { checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type Ctx = { params: Promise<{ id: string }> };

export function POST(request: Request, ctx: Ctx) {
  return forumApi(async () => {
    checkOrigin(request);
    return submitTopic(await requireActor(request.headers), (await ctx.params).id);
  });
}
