import { offerActionSchema } from '@/features/offers/contracts';
import {
  acceptOffer,
  cancelOffer,
  counterOffer,
  rejectOffer,
  withdrawOffer,
} from '@/features/offers/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

type RouteContext = { params: Promise<{ id: string }> };

export function POST(request: Request, context: RouteContext) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const { id } = await context.params;
    const input = offerActionSchema.parse(await jsonBody(request));

    switch (input.action) {
      case 'ACCEPT':
        return acceptOffer(actor, id);
      case 'REJECT':
        return rejectOffer(actor, id);
      case 'WITHDRAW':
        return withdrawOffer(actor, id);
      case 'CANCEL':
        return cancelOffer(actor, id);
      case 'COUNTER':
        return counterOffer(actor, id, {
          amountKurus: input.amountKurus,
          clientOfferId: input.clientOfferId,
        });
    }
  });
}
