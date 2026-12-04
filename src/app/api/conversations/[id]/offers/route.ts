import { createOfferSchema } from '@/features/offers/contracts';
import { createOffer } from '@/features/offers/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function POST(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    return createOffer(
      await requireActor(request.headers),
      (await context.params).id,
      createOfferSchema.parse(await jsonBody(request)),
    );
  });
}
