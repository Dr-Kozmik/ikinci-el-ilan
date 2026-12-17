import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { RESEND_SECONDS } from './policy';

export function authDigest(purpose: string, value: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('BETTER_AUTH_SECRET is too short');
  return createHmac('sha256', secret).update(purpose).update('\0').update(value).digest('hex');
}

// Only enable behind an ingress that strips and overwrites this single-IP header.
// Without a trusted peer address all clients share a conservative bucket.
export function clientRateIdentity(headers: Headers) {
  const header = process.env.AUTH_TRUSTED_IP_HEADER;
  const ip = header && headers.get(header)?.trim();
  if (!ip || !isIP(ip)) return 'shared';
  return isIP(ip) === 6 ? new URL('http://[' + ip + ']').hostname : ip;
}

async function charge(label: string, identity: string, seconds: number, max: number) {
  const key = authDigest(label, identity);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "AuthRateBucket" AS bucket ("key", "startedAt", "count")
    VALUES (${key}, CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 1)
    ON CONFLICT ("key") DO UPDATE SET
      "startedAt" = CASE WHEN bucket."startedAt" <= EXCLUDED."startedAt" - ${seconds} * interval '1 second'
                        THEN EXCLUDED."startedAt" ELSE bucket."startedAt" END,
      "count" = CASE WHEN bucket."startedAt" <= EXCLUDED."startedAt" - ${seconds} * interval '1 second'
                    THEN 1 ELSE bucket."count" + 1 END
    WHERE bucket."count" < ${max} OR bucket."startedAt" <= EXCLUDED."startedAt" - ${seconds} * interval '1 second'
    RETURNING "count"
  `;
  if (!rows.length) throw new AppError('RATE_LIMITED', 'Çok fazla deneme yaptın. Bir süre sonra tekrar dene.', 429);
}

type RateLimitedAuthOperation = 'send' | 'verify' | 'login' | 'setup' | 'change-password' | 'reset-send' | 'reset-verify';

export async function chargeIp(operation: RateLimitedAuthOperation, headers: Headers) {
  await charge(operation + ':ip', clientRateIdentity(headers), 600, operation === 'send' || operation === 'reset-send' ? 30 : 60);
}

export async function chargeAddress(operation: RateLimitedAuthOperation, email: string) {
  if (operation === 'send' || operation === 'reset-send') await charge('resend', email, RESEND_SECONDS, 1);
  await charge(operation + ':address', email, 600, operation === 'send' || operation === 'reset-send' ? 5 : 10);
}
