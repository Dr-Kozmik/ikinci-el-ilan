import 'server-only';
import { clientRateIdentity } from '@/features/auth/limits';
import { AppError } from '@/lib/errors';
import { enforceRateLimit, RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { getOptionalViewer, isGuest, type Viewer } from '@/lib/viewer';

/**
 * Entry point of every public READ route (ADR-012). Members pass through untouched; a guest is charged
 * against a per-client-IP bucket (`clientRateIdentity` trusts only `AUTH_TRUSTED_IP_HEADER`; without it all
 * guests share one conservative bucket). 404 when no campus is configured, 429 + Retry-After when exceeded.
 */
export async function requireReadViewer(request: Request, rule: RateLimitRule = RATE_LIMITS.guestRead): Promise<Viewer> {
  const viewer = await getOptionalViewer(request.headers);
  if (!viewer) throw new AppError('NOT_FOUND', 'Bulunamadı.', 404);
  if (isGuest(viewer)) await enforceRateLimit(rule, `ip:${clientRateIdentity(request.headers)}`);
  return viewer;
}
