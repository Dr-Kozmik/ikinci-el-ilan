import { markAllNotificationsRead } from '@/features/notifications/service';
import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    return markAllNotificationsRead(await requireActor(request.headers));
  });
}
