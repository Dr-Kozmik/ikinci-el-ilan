import { getConversation } from '@/features/conversations/service';
import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function GET(request: Request, context: RouteContext) {
  return api(async () =>
    getConversation(await requireActor(request.headers), (await context.params).id),
  );
}
