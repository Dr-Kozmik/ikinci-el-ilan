import { markReadSchema } from '@/features/conversations/contracts';
import { markRead } from '@/features/conversations/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function POST(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const { lastMessageId } = markReadSchema.parse(await jsonBody(request));
    return markRead(actor, (await context.params).id, lastMessageId);
  });
}
