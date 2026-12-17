import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const delivered = vi.hoisted(() => [] as { email: string; otp: string; purpose: string }[]);
vi.mock('@/lib/mail', () => ({ sendCampusCode: async (email: string, otp: string, purpose: string) => { delivered.push({ email, otp, purpose }); } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
const url = process.env.INTEGRATION_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('An isolated test database is required');
process.env.DATABASE_URL = url;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.BETTER_AUTH_SECRET = 'password-auth-test-secret-at-least-32-characters';
process.env.AUTH_TRUSTED_IP_HEADER = 'x-test-ip';
const { db } = await import('@/lib/db');
const { handleAuthRequest, hasPassword } = await import('@/lib/auth');
const { createProfile } = await import('@/features/profiles/service');
const run = randomUUID().slice(0, 8);
const email = `qa-${run}@ogr.akdeniz.edu.tr`;
const oldEmail = `qa-old-${run}@ogr.akdeniz.edu.tr`;
const secret = 'Long unique test password 123!';
let campusId: string;
let ownCampus = false;
let cookie = '';
let previousCookie = '';
let otp = '';
let userId = '';
let ipCounter = 0;
const headers = (session = '') => new Headers({ origin: 'http://localhost:3000', 'content-type': 'application/json', cookie: session, 'x-test-ip': `192.0.2.${++ipCounter}` });
async function call(path: string, body: unknown = {}, session = '') {
  return handleAuthRequest(new Request('http://localhost:3000/api/auth/' + path, { method: 'POST', headers: headers(session), body: JSON.stringify(body) }));
}
function cookies(r: Response) { return r.headers.getSetCookie().map(v => v.split(';')[0]).join('; '); }
async function session(c: string) { return handleAuthRequest(new Request('http://localhost:3000/api/auth/get-session', { headers: { cookie: c } })); }

beforeAll(async () => {
  const domain = await db.universityDomain.findUnique({ where: { domain: 'ogr.akdeniz.edu.tr' } });
  if (domain) campusId = domain.universityId;
  else { ownCampus = true; campusId = (await db.university.create({ data: { slug: `auth-${run}`, name: 'Auth test', domains: { create: { domain: 'ogr.akdeniz.edu.tr' } } } })).id; }
});
afterAll(async () => {
  await db.verification.deleteMany({ where: { identifier: { contains: run } } });
  await db.user.deleteMany({ where: { email: { in: [email, oldEmail] } } });
  if (ownCampus) { await db.universityDomain.deleteMany({ where: { universityId: campusId } }); await db.university.delete({ where: { id: campusId } }); }
  await db.$disconnect();
});

describe('one-time student verification and password login', () => {
  it('keeps campus and endpoint restrictions, including direct password sign-up', async () => {
    expect((await call('sign-up/email', { email, password: secret, name: 'Test' })).status).toBe(404);
    expect((await call('sign-in/email', { email: 'test@gmail.com', password: secret })).status).toBe(400);
    const crossOrigin = new Request('http://localhost:3000/api/auth/sign-in/email', { method: 'POST', headers: { origin: 'https://evil.invalid', 'content-type': 'application/json' }, body: JSON.stringify({ email, password: secret }) });
    expect((await handleAuthRequest(crossOrigin)).status).toBe(403);
  });
  it('verifies once, creates a password without plaintext storage, and creates the masked profile', async () => {
    expect((await call('email-otp/send-verification-otp', { email, type: 'sign-in' })).status).toBe(200);
    otp = delivered.at(-1)!.otp;
    expect(delivered.at(-1)?.purpose).toBe('verification');
    const verify = await call('sign-in/email-otp', { email, otp });
    expect(verify.status).toBe(200); cookie = cookies(verify);
    userId = (await db.user.findUniqueOrThrow({ where: { email } })).id;
    expect((await call('set-password', { newPassword: secret })).status).toBe(401);
    expect((await call('set-password', { newPassword: 'short' }, cookie)).status).toBe(400);
    expect((await call('set-password', { newPassword: secret }, cookie)).status).toBe(200);
    expect(await hasPassword(userId)).toBe(true);
    const account = await db.account.findFirstOrThrow({ where: { userId, providerId: 'credential' } });
    expect(account.password).not.toBe(secret);
    const profile = await createProfile({ displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: null }, headers(cookie));
    expect(profile.displayName).toBe('D**** K****');
  });
  it('uses password on subsequent logins and refuses registration OTP as an alternate login', async () => {
    expect((await call('sign-in/email', { email, password: 'incorrect password' })).status).toBe(401);
    const login = await call('sign-in/email', { email, password: secret });
    expect(login.status).toBe(200); previousCookie = cookies(login);
    expect(await (await session(previousCookie)).json()).toEqual({ user: { id: userId } });
    // No code is emitted and no password can be overwritten by set-password.
    const count = delivered.length;
    const { authDigest } = await import('@/features/auth/limits');
    await db.authRateBucket.deleteMany({ where: { key: authDigest('resend', email) } });
    expect((await call('email-otp/send-verification-otp', { email, type: 'sign-in' })).status).toBe(200);
    expect(delivered.length).toBe(count);
    expect((await call('sign-in/email-otp', { email, otp })).status).toBe(400);
    expect((await call('set-password', { newPassword: 'replacement password' }, cookie)).status).toBe(409);
  });
  it('resets with a separate single-use code, revokes old sessions and invalidates the old password', async () => {
    const { authDigest } = await import('@/features/auth/limits');
    await db.authRateBucket.deleteMany({ where: { key: authDigest('resend', email) } });
    expect((await call('email-otp/request-password-reset', { email })).status).toBe(200);
    const reset = delivered.at(-1)!;
    expect(reset.purpose).toBe('reset');
    expect((await call('email-otp/reset-password', { email, otp: reset.otp === '000000' ? '111111' : '000000', password: secret + 'new' })).status).toBe(400);
    expect((await call('email-otp/reset-password', { email, otp: reset.otp, password: secret + 'new' })).status).toBe(200);
    expect(await (await session(previousCookie)).json()).toBeNull();
    expect((await call('sign-in/email', { email, password: secret })).status).toBe(401);
    expect((await call('sign-in/email', { email, password: secret + 'new' })).status).toBe(200);
    expect((await call('email-otp/reset-password', { email, otp: reset.otp, password: secret + 'again' })).status).toBe(400);
  });
  it('changes password, rotates the session cookie, revokes other sessions and invalidates the old password', async () => {
    const currentSecret = secret + 'new';
    const updatedSecret = secret + 'changed!';
    const loginA = await call('sign-in/email', { email, password: currentSecret });
    const loginB = await call('sign-in/email', { email, password: currentSecret });
    expect(loginA.status).toBe(200);
    expect(loginB.status).toBe(200);
    const sessionA = cookies(loginA);
    const sessionB = cookies(loginB);
    expect(await (await session(sessionA)).json()).toEqual({ user: { id: userId } });
    expect(await (await session(sessionB)).json()).toEqual({ user: { id: userId } });

    expect((await call('change-password', { currentPassword: currentSecret, newPassword: updatedSecret })).status).toBe(401);
    expect((await call('change-password', { currentPassword: 'wrong current password', newPassword: updatedSecret }, sessionA)).status).toBe(400);
    expect((await call('change-password', { currentPassword: currentSecret, newPassword: currentSecret }, sessionA)).status).toBe(400);
    expect((await call('change-password', { currentPassword: currentSecret, newPassword: 'short' }, sessionA)).status).toBe(400);

    const changed = await call('change-password', {
      currentPassword: currentSecret,
      newPassword: updatedSecret,
      revokeOtherSessions: true,
    }, sessionA);
    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({ success: true });

    const rotatedCookie = cookies(changed);
    expect(rotatedCookie).toBeTruthy();
    expect(rotatedCookie).not.toBe(sessionA);
    expect(await (await session(rotatedCookie)).json()).toEqual({ user: { id: userId } });
    expect(await (await session(sessionA)).json()).toBeNull();
    expect(await (await session(sessionB)).json()).toBeNull();
    expect((await call('sign-in/email', { email, password: currentSecret })).status).toBe(401);
    expect((await call('sign-in/email', { email, password: updatedSecret })).status).toBe(200);
  });
  it('does not reveal missing recovery accounts and does not create them', async () => {
    const missing = `qa-missing-${run}@ogr.akdeniz.edu.tr`;
    const count = delivered.length;
    expect(await (await call('email-otp/request-password-reset', { email: missing })).json()).toEqual({ success: true });
    expect(delivered.length).toBe(count);
    expect(await db.user.findUnique({ where: { email: missing } })).toBeNull();
  });
  it('lets an existing OTP member set their first password without changing their profile', async () => {
    const user = await db.user.create({ data: { email: oldEmail, emailVerified: true, name: 'Old', profile: { create: { universityId: campusId, displayName: 'O****', emailVerifiedAt: new Date() } } } });
    const profile = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    await call('email-otp/send-verification-otp', { email: oldEmail, type: 'sign-in' });
    const verified = await call('sign-in/email-otp', { email: oldEmail, otp: delivered.at(-1)!.otp });
    const c = cookies(verified);
    const concurrent = await Promise.all([call('set-password', { newPassword: secret }, c), call('set-password', { newPassword: secret }, c)]);
    expect(concurrent.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).id).toBe(profile.id);
    expect((await call('sign-in/email', { email: oldEmail, password: secret })).status).toBe(200);
  });
  it('retains bans for password sign-in and recovery', async () => {
    await db.user.update({ where: { email: oldEmail }, data: { banned: true } });
    expect((await call('sign-in/email', { email: oldEmail, password: secret })).ok).toBe(false);
    const { authDigest } = await import('@/features/auth/limits');
    await db.authRateBucket.deleteMany({ where: { key: authDigest('resend', oldEmail) } });
    const count = delivered.length;
    expect((await call('email-otp/request-password-reset', { email: oldEmail })).status).toBe(200);
    expect(delivered.length).toBe(count);
  });
});
