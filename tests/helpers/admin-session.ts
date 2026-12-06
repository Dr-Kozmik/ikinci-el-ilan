import { createHmac, randomBytes } from 'node:crypto';

/**
 * Builds the signed Better Auth session cookie for a Session row created directly in the database, so
 * authorization tests can act as any role without the e-mail OTP round trip. Cookie name and signature
 * format follow better-auth (`<token>.<base64 HMAC-SHA256(secret, token)>`, URL-encoded); non-secure
 * (http) deployments use the unprefixed name.
 */
export function sessionCookieFor(token: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

export function newSessionToken(): string {
  return randomBytes(24).toString('base64url');
}

type SessionDb = {
  session: { create(args: { data: { token: string; userId: string; expiresAt: Date } }): Promise<unknown> };
};

export async function createSessionCookie(db: SessionDb, userId: string, secret: string): Promise<string> {
  const token = newSessionToken();
  await db.session.create({ data: { token, userId, expiresAt: new Date(Date.now() + 86_400_000) } });
  return sessionCookieFor(token, secret);
}
