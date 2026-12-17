import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { publishListing } from '@/features/listings/service';

export function POST(r: Request, c: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(r);
    return publishListing(await requireActor(), (await c.params).id);
  });
}
