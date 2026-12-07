import 'server-only';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireAdmin, requireModerator, type Actor } from '@/lib/permissions';

type Role = 'MODERATOR' | 'ADMIN';

/**
 * Every /api/admin route goes through here: role check on the server first (401 anonymous, 403 USER or
 * MODERATOR on admin-only routes), then the origin check for writes, then the handler.
 */
export function adminGet(role: Role, handler: (actor: Actor, request: Request) => Promise<unknown>) {
  return (request: Request) =>
    api(async () => handler(await (role === 'ADMIN' ? requireAdmin() : requireModerator()), request));
}

export function adminPost<P extends Record<string, string> = Record<string, string>>(
  role: Role,
  handler: (actor: Actor, body: unknown, params: P) => Promise<unknown>,
) {
  return (request: Request, context: { params: Promise<P> }) =>
    api(async () => {
      const actor = await (role === 'ADMIN' ? requireAdmin() : requireModerator());
      checkOrigin(request);
      return handler(actor, await jsonBody(request), await context.params);
    });
}

export function queryOf(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}
