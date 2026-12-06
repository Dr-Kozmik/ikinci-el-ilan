import { createHmac, randomBytes } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../src/generated/prisma/client';
import { CAMPUS_DOMAIN, makeSyntheticEmail } from './auth';
import { E2E_BASE_URL, getE2eDatabaseUrl } from './env';

/**
 * Signs a member in without the OTP mail round trip (no Mailpit needed): inserts a verified synthetic user, a
 * profile and a Better Auth session straight into the isolated E2E database and sets the signed session cookie.
 * Use `loginWithOtp` when the login flow itself is under test.
 */
export async function signInSynthetic(
  context: BrowserContext,
  options: { displayName?: string; role?: 'USER' | 'MODERATOR' | 'ADMIN' } = {},
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('BETTER_AUTH_SECRET must be set for signInSynthetic.');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getE2eDatabaseUrl() }) });
  try {
    const domain = await db.universityDomain.findUniqueOrThrow({ where: { domain: CAMPUS_DOMAIN }, select: { universityId: true } });
    const email = makeSyntheticEmail('shell');
    const displayName = options.displayName ?? 'Kabuk Testi';
    const user = await db.user.create({
      data: {
        name: displayName,
        email,
        emailVerified: true,
        role: options.role ?? 'USER',
        profile: { create: { universityId: domain.universityId, displayName, emailVerifiedAt: new Date() } },
      },
      select: { id: true },
    });
    const token = randomBytes(24).toString('base64url');
    await db.session.create({ data: { token, userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) } });
    const signature = createHmac('sha256', secret).update(token).digest('base64');
    await context.addCookies([
      {
        name: 'better-auth.session_token',
        value: encodeURIComponent(`${token}.${signature}`),
        url: E2E_BASE_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    return { userId: user.id, email, displayName };
  } finally {
    await db.$disconnect();
  }
}
