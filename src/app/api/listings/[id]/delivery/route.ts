import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { confirmListingDelivery } from '@/features/listings/service';

/** Two-sided handover confirmation (ADR-013): body `{ action: 'DELIVERED' | 'RECEIVED' }`. */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(request);
    return confirmListingDelivery(await requireActor(), (await context.params).id, await jsonBody(request));
  });
}
