import { listNotifications } from '@/features/notifications/service';
import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function GET(request: Request) {
  return api(async () =>
    listNotifications(
      await requireActor(request.headers),
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}
