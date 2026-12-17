import { clearConversation, getConversation } from '@/features/conversations/service';
import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function GET(request: Request, context: RouteContext) {
  return api(async () =>
    getConversation(await requireActor(request.headers), (await context.params).id),
  );
}

/** "Sohbeti sil": deletes the conversation for the signed-in member only (ADR-019). No request body. */
export function DELETE(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    return clearConversation(await requireActor(request.headers), (await context.params).id);
  });
}
