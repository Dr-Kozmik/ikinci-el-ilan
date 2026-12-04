import { listUserEvents } from '@/features/events/service';
import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return api(async () =>
    listUserEvents(
      await requireActor(request.headers),
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}
