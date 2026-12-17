import { listOwnOffers } from '@/features/offers/service';
import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor(request.headers);
    const { searchParams } = new URL(request.url);
    const page = await listOwnOffers(actor, {
      direction: searchParams.has('direction') ? searchParams.get('direction') : undefined,
      limit: searchParams.has('limit') ? searchParams.get('limit') : undefined,
      cursor: searchParams.has('cursor') ? searchParams.get('cursor') : undefined,
    });
    return Response.json(page, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  });
}
