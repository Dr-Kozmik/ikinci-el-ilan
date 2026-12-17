import 'server-only';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { emailOTP } from 'better-auth/plugins';
import { headers as nextHeaders } from 'next/headers';
import type { Prisma } from '@/generated/prisma/client';
import { authOperation, CAMPUS_DOMAIN, campusEmail, OTP_SECONDS, sendCodeBody, verifyCodeBody, passwordChangeBody, passwordLoginBody, passwordSetupBody, resetRequestBody, resetPasswordBody } from '@/features/auth/policy';
import { isBanActive, isBanExpired } from '@/features/auth/ban';
import { authDigest, chargeAddress, chargeIp } from '@/features/auth/limits';
import { db } from './db';
import { AppError } from './errors';
import { api, checkOrigin, jsonBody } from './http';
import { sendCampusCode } from './mail';

type PendingMail = { email: string; otp: string; purpose: 'verification' | 'reset' };

function makeAuth(client: Prisma.TransactionClient, queueMail?: (mail: PendingMail) => void) {
  const baseURL = process.env.BETTER_AUTH_URL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!baseURL || !secret || secret.length < 32) throw new Error('Missing auth configuration');
  const origin = new URL(baseURL);
  const secure = origin.protocol === 'https:';
  if (!secure && !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) throw new Error('HTTPS is required');
  return betterAuth({
    secret, baseURL, trustedOrigins: [origin.origin],
    database: prismaAdapter(client, { provider: 'postgresql', transaction: false }),
    emailAndPassword: { enabled: true, disableSignUp: true, requireEmailVerification: true, minPasswordLength: 10, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true },
    rateLimit: { enabled: false }, // All public OTP operations charge persistent address and IP buckets.
    advanced: { useSecureCookies: secure, defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure },
      ipAddress: { disableIpTracking: true } },
    logger: { disabled: true },
    session: { expiresIn: 7 * 86400, cookieCache: { enabled: false } },
    databaseHooks: {
      session: { create: { before: async session => {
        const user = await client.user.findUnique({ where: { id: session.userId },
          select: { email: true, banned: true, bannedUntil: true, emailVerified: true } });
        if (!user || isBanActive(user) || !user.emailVerified || !campusEmail.safeParse(user.email).success) return false;
      } } },
    },
    plugins: [emailOTP({
      otpLength: 6, expiresIn: OTP_SECONDS, allowedAttempts: 5,
      storeOTP: { hash: async otp => authDigest('sign-in:otp', otp) },
      resendStrategy: 'rotate',
      async sendVerificationOTP({ email, otp, type }) {
        if (!queueMail || !['sign-in', 'forget-password'].includes(type) || !campusEmail.safeParse(email).success) throw new Error('Unavailable delivery');
        queueMail({ email, otp, purpose: type === 'forget-password' ? 'reset' : 'verification' });
      },
    })],
  });
}

let reader: ReturnType<typeof makeAuth> | undefined;

export async function getVerifiedIdentity(headers?: Headers) {
  const requestHeaders = headers ?? await nextHeaders();
  if (!requestHeaders.get('cookie')) return null;
  reader ??= makeAuth(db);
  const current = await reader.api.getSession({ headers: requestHeaders });
  if (!current) return null;
  const user = await db.user.findUnique({ where: { id: current.user.id },
    select: { id: true, role: true, banned: true, bannedUntil: true, emailVerified: true, email: true } });
  if (!user || isBanActive(user) || !user.emailVerified || !campusEmail.safeParse(user.email).success) return null;
  if (isBanExpired(user)) {
    // The temporary ban ran out: clear the flags so admin lists and queries agree. Best effort, never blocks the request.
    await db.user.updateMany({ where: { id: user.id, banned: true, bannedUntil: { lte: new Date() } },
      data: { banned: false, bannedUntil: null, bannedReason: null } }).catch(() => undefined);
  }
  const campus = await db.universityDomain.findUnique({ where: { domain: CAMPUS_DOMAIN }, select: { universityId: true } });
  if (!campus) throw new AppError('CAMPUS_UNAVAILABLE', 'Kampüs erişimi geçici olarak kullanılamıyor.', 503);
  return { userId: user.id, universityId: campus.universityId, role: user.role };
}

export async function requireVerifiedIdentity(headers?: Headers) {
  const identity = await getVerifiedIdentity(headers);
  if (!identity) throw new AppError('UNAUTHORIZED', 'Devam etmek için giriş yap.', 401);
  return identity;
}

function publicResult(source: Response, value: unknown) {
  const response = Response.json(value, { headers: { 'Cache-Control': 'private, no-store' } });
  for (const cookie of source.headers.getSetCookie()) response.headers.append('set-cookie', cookie);
  return response;
}

export function handleAuthRequest(request: Request) {
  return api(async () => {
    const operation = authOperation(request.method, new URL(request.url));
    if (!operation) throw new AppError('NOT_FOUND', 'Bulunamadı.', 404);
    checkOrigin(request);
    if (operation === 'session') {
      const identity = await getVerifiedIdentity(request.headers);
      return identity ? { user: { id: identity.userId } } : null;
    }
    if (operation === 'logout') {
      reader ??= makeAuth(db);
      const response = await reader.handler(new Request(request.url, {
        method: 'POST', headers: { cookie: request.headers.get('cookie') ?? '', origin: request.headers.get('origin')!,
          'content-type': 'application/json' }, body: '{}',
      }));
      if (!response.ok) throw new AppError('LOGOUT_FAILED', 'Çıkış yapılamadı.', 400);
      return publicResult(response, { success: true });
    }
    await chargeIp(operation, request.headers);
    const input = await jsonBody(request);
    if (operation === 'setup') {
      const body = passwordSetupBody.parse(input);
      const identity = await requireVerifiedIdentity(request.headers);
      const user = await db.user.findUniqueOrThrow({ where: { id: identity.userId }, select: { email: true } });
      await chargeAddress('setup', user.email);
      await db.$transaction(async tx => {
        const lockKey = authDigest('sign-in:lock', user.email);
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
        if (await tx.account.findFirst({ where: { userId: identity.userId, providerId: 'credential', password: { not: null } } })) {
          throw new AppError('PASSWORD_EXISTS', 'Şifren zaten var. Şifremi unuttum adımını kullan.', 409);
        }
        await makeAuth(tx).api.setPassword({ body, headers: request.headers });
      }, { timeout: 15000 });
      return { success: true };
    }
    if (operation === 'change-password') {
      const parsed = passwordChangeBody.safeParse(input);
      if (!parsed.success) {
        throw new AppError('INVALID_INPUT', 'Mevcut şifreni ve en az 10 karakterlik yeni şifreni kontrol et.', 400);
      }
      const body = parsed.data;
      if (body.currentPassword === body.newPassword) {
        throw new AppError('SAME_PASSWORD', 'Yeni şifren mevcut şifrenden farklı olmalı.', 400);
      }
      const identity = await requireVerifiedIdentity(request.headers);
      const user = await db.user.findUniqueOrThrow({ where: { id: identity.userId }, select: { email: true } });
      await chargeAddress('change-password', user.email);
      const response = await db.$transaction(async tx => {
        const lockKey = authDigest('sign-in:lock', user.email);
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
        const credential = await tx.account.findFirst({
          where: { userId: identity.userId, providerId: 'credential', password: { not: null } },
          select: { id: true },
        });
        if (!credential) {
          throw new AppError('PASSWORD_NOT_SET', 'Henüz şifre oluşturmadın. Önce şifre oluştur.', 409);
        }
        const result = await makeAuth(tx).handler(new Request(request.url, {
          method: 'POST',
          headers: {
            cookie: request.headers.get('cookie') ?? '',
            origin: request.headers.get('origin')!,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            currentPassword: body.currentPassword,
            newPassword: body.newPassword,
            revokeOtherSessions: body.revokeOtherSessions ?? true,
          }),
        }));
        if (result.status >= 500) throw new AppError('AUTH_UNAVAILABLE', 'Giriş hizmetine ulaşılamadı.', 503);
        return result;
      }, { timeout: 15000 });
      if (!response.ok) {
        if (response.status === 401) throw new AppError('UNAUTHORIZED', 'Devam etmek için giriş yap.', 401);
        throw new AppError('INVALID_PASSWORD', 'Mevcut şifren hatalı.', 400);
      }
      return publicResult(response, { success: true });
    }
    const schema = operation === 'send' ? sendCodeBody : operation === 'verify' ? verifyCodeBody
      : operation === 'login' ? passwordLoginBody : operation === 'reset-send' ? resetRequestBody : resetPasswordBody;
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new AppError('INVALID_INPUT', 'Üniversite e-postanı, şifreni ve girdiğin bilgileri kontrol et.', 400);
    const body = parsed.data;
    await chargeAddress(operation, body.email);
    const mail: PendingMail[] = [];
    const response = await db.$transaction(async tx => {
      // A single canonical address serializes resend, failed attempts and successful redemption.
      // The adapter uses this same transaction for verification, user and session writes.
      const lockKey = authDigest('sign-in:lock', body.email);
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      // Registration OTP cannot be used as a passwordless login once a password exists.
      const user = await tx.user.findUnique({ where: { email: body.email }, select: { id: true, banned: true, bannedUntil: true, emailVerified: true } });
      if (operation === 'send' || operation === 'verify') {
        const credential = user && await tx.account.findFirst({ where: { userId: user.id, providerId: 'credential', password: { not: null } }, select: { id: true } });
        if (credential || (user && isBanActive(user))) {
          return Response.json(operation === 'send' ? { success: true } : { error: true }, { status: operation === 'send' ? 200 : 400 });
        }
      }
      if (operation === 'reset-send' && user && (isBanActive(user) || !user.emailVerified)) return Response.json({ success: true });
      if (operation === 'reset-verify' && (!user || isBanActive(user) || !user.emailVerified)) return Response.json({ error: true }, { status: 400 });
      const instance = makeAuth(tx, item => mail.push(item));
      const result = await instance.handler(new Request(request.url, { method: 'POST',
        headers: { 'content-type': 'application/json', origin: request.headers.get('origin')! },
        body: JSON.stringify(body) }));
      if (result.status >= 500) throw new AppError('AUTH_UNAVAILABLE', 'Giriş hizmetine ulaşılamadı.', 503);
      return result; // Commit failed-attempt accounting for 4xx as well.
    }, { timeout: 15000 });
    if (!response.ok) {
      if (response.status === 429) throw new AppError('RATE_LIMITED', 'Bir süre sonra tekrar dene.', 429);
      if (operation === 'login') throw new AppError('LOGIN_INVALID', 'E-posta veya şifre hatalı. İlk girişinse önce kayıt ol ya da şifre oluştur.', 401);
      throw new AppError('CODE_INVALID', 'Kod geçersiz ya da süresi dolmuş. Yeni kod isteyebilirsin.', 400);
    }
    for (const item of mail) await sendCampusCode(item.email, item.otp, item.purpose);
    return publicResult(response, { success: true });
  });
}

export async function hasPassword(userId: string) {
  return Boolean(await db.account.findFirst({ where: { userId, providerId: 'credential', password: { not: null } }, select: { id: true } }));
}
