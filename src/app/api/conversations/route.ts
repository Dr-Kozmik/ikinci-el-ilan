import { createConversationSchema } from '@/features/conversations/contracts';
import { createOrGetConversation, listConversations } from '@/features/conversations/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function GET(request: Request) {
  return api(async () =>
    listConversations(
      await requireActor(request.headers),
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}

export function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const { listingId } = createConversationSchema.parse(await jsonBody(request));
    return createOrGetConversation(actor, listingId);
  });
}
