import { createOwnDeletionRequest, getOwnDeletionRequest } from '@/features/profiles/deletion-request';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

/** Latest own request or `{ request: null }`. */
export function GET(request: Request) {
  return api(async () => ({ request: await getOwnDeletionRequest(await requireActor(request.headers)) }));
}

/** Files a new request; 409 while one is still open. */
export function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const created = await createOwnDeletionRequest(actor, await jsonBody(request));
    return Response.json({ request: created }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  });
}
