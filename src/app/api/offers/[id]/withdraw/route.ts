import { withdrawOffer } from '@/features/offers/service';
import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function POST(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    return withdrawOffer(await requireActor(request.headers), (await context.params).id);
  });
}
