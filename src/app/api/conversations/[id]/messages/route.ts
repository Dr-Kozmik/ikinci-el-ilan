import { sendMessageSchema } from '@/features/conversations/contracts';
import { listMessages, sendMessage } from '@/features/conversations/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function GET(request: Request, context: RouteContext) {
  return api(async () =>
    listMessages(
      await requireActor(request.headers),
      (await context.params).id,
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}

export function POST(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    return sendMessage(
      await requireActor(request.headers),
      (await context.params).id,
      sendMessageSchema.parse(await jsonBody(request)),
    );
  });
}
