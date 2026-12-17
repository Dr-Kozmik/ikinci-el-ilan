import { describe, expect, it } from 'vitest';
import {
  authOperation,
  passwordChangeBody,
  passwordLoginBody,
  resetPasswordBody,
  passwordSetupBody,
  CAMPUS_DOMAIN,
  campusEmail,
  OTP_SECONDS,
  RESEND_SECONDS,
  safeReturnPath,
  sendCodeBody,
  verifyCodeBody,
} from '@/features/auth/policy';

describe('auth policy constants', () => {
  it('enforces Akdeniz student domain and expected OTP timings', () => {
    expect(CAMPUS_DOMAIN).toBe('ogr.akdeniz.edu.tr');
    expect(OTP_SECONDS).toBe(300);
    expect(RESEND_SECONDS).toBe(60);
  });
});

describe('campusEmail', () => {
  it('accepts, trims, and lowercases valid student campus addresses', () => {
    expect(campusEmail.parse('20231234567@ogr.akdeniz.edu.tr')).toBe('20231234567@ogr.akdeniz.edu.tr');
    expect(campusEmail.parse('  Ogrenci.Test@OGR.AKDENIZ.EDU.TR  ')).toBe('ogrenci.test@ogr.akdeniz.edu.tr');
  });

  it('rejects non-allowlisted domains including parent, sub, and lookalike domains', () => {
    const rejected = [
      'student@gmail.com',
      'student@akdeniz.edu.tr',
      'student@sub.ogr.akdeniz.edu.tr',
      'student@fakeogr.akdeniz.edu.tr',
      'student@ogr.akdeniz.edu.tr.evil.com',
      'student@ogr-akdeniz.edu.tr',
    ];
    for (const value of rejected) {
      expect(campusEmail.safeParse(value).success, value).toBe(false);
    }
  });

  it('rejects malformed, empty, non-ASCII, and overly long emails', () => {
    expect(campusEmail.safeParse('').success).toBe(false);
    expect(campusEmail.safeParse('not-an-email').success).toBe(false);
    expect(campusEmail.safeParse('öğrenci@ogr.akdeniz.edu.tr').success).toBe(false);
    expect(campusEmail.safeParse('a b@ogr.akdeniz.edu.tr').success).toBe(false);
    expect(campusEmail.safeParse(`${'a'.repeat(240)}@ogr.akdeniz.edu.tr`).success).toBe(false);
  });
});

describe('OTP request schemas', () => {
  it('validates sendCodeBody strictly', () => {
    expect(sendCodeBody.parse({ email: '  Test@OGR.AKDENIZ.EDU.TR ', type: 'sign-in' })).toEqual({
      email: 'test@ogr.akdeniz.edu.tr',
      type: 'sign-in',
    });
    expect(sendCodeBody.safeParse({ email: 'test@ogr.akdeniz.edu.tr', type: 'email-verification' }).success).toBe(false);
    expect(sendCodeBody.safeParse({ email: 'test@ogr.akdeniz.edu.tr', type: 'sign-in', extra: true }).success).toBe(false);
    expect(sendCodeBody.safeParse({ email: 'test@gmail.com', type: 'sign-in' }).success).toBe(false);
  });

  it('validates verifyCodeBody strictly with 6-digit numeric codes', () => {
    expect(verifyCodeBody.parse({ email: 'Test@ogr.akdeniz.edu.tr', otp: '012345' })).toEqual({
      email: 'test@ogr.akdeniz.edu.tr',
      otp: '012345',
    });
    for (const badOtp of ['', '12345', '1234567', '12345a', '123 45', 'abcdef']) {
      expect(verifyCodeBody.safeParse({ email: 'test@ogr.akdeniz.edu.tr', otp: badOtp }).success, badOtp).toBe(false);
    }
    expect(verifyCodeBody.safeParse({ email: 'test@ogr.akdeniz.edu.tr', otp: '123456', role: 'MODERATOR' }).success).toBe(false);
  });
});

describe('authOperation', () => {
  it('maps exact allowlisted Better Auth endpoints and methods', () => {
    expect(authOperation('POST', new URL('http://localhost:3000/api/auth/email-otp/send-verification-otp'))).toBe('send');
    expect(authOperation('POST', new URL('http://localhost:3000/api/auth/sign-in/email-otp'))).toBe('verify');
    expect(authOperation('GET', new URL('http://localhost:3000/api/auth/get-session'))).toBe('session');
    expect(authOperation('POST', new URL('http://localhost:3000/api/auth/sign-out'))).toBe('logout');
  });

  it('rejects wrong methods, query strings, and non-allowlisted endpoints', () => {
    expect(authOperation('GET', new URL('http://localhost:3000/api/auth/email-otp/send-verification-otp'))).toBeUndefined();
    expect(authOperation('POST', new URL('http://localhost:3000/api/auth/get-session'))).toBeUndefined();
    expect(authOperation('GET', new URL('http://localhost:3000/api/auth/sign-out'))).toBeUndefined();
    expect(authOperation('GET', new URL('http://localhost:3000/api/auth/get-session?x=1'))).toBeUndefined();
    expect(authOperation('POST', new URL('http://localhost:3000/api/auth/sign-up/email'))).toBeUndefined();
    expect(authOperation('GET', new URL('http://localhost:3000/api/auth/callback/google'))).toBeUndefined();
  });
});

describe('safeReturnPath', () => {
  it('allows internal allowlisted routes with optional query parameters', () => {
    expect(safeReturnPath('/kesfet')).toBe('/kesfet');
    expect(safeReturnPath('/kesfet?q=termo+2&sort=newest')).toBe('/kesfet?q=termo+2&sort=newest');
    expect(safeReturnPath('/ilan/clx123')).toBe('/ilan/clx123');
    expect(safeReturnPath('/ilan/yeni')).toBe('/ilan/yeni');
    expect(safeReturnPath('/ilanlarim')).toBe('/ilanlarim');
    expect(safeReturnPath('/ilanlarim?status=RESERVED')).toBe('/ilanlarim?status=RESERVED');
    expect(safeReturnPath('/ilanlarim/taslaklar')).toBe('/ilanlarim/taslaklar');
    expect(safeReturnPath('/mesajlar/conv-1')).toBe('/mesajlar/conv-1');
    expect(safeReturnPath('/kaydedilenler')).toBe('/kaydedilenler');
    expect(safeReturnPath('/profil')).toBe('/profil');
    expect(safeReturnPath('/profil/olustur')).toBe('/profil/olustur');
    expect(safeReturnPath('/profil/ilanlarim?status=ACTIVE')).toBe('/profil/ilanlarim?status=ACTIVE');
    expect(safeReturnPath('/bildirimler')).toBe('/bildirimler');
    expect(safeReturnPath('/ayarlar')).toBe('/ayarlar');
    expect(safeReturnPath('/yonetim/raporlar')).toBe('/yonetim/raporlar');
  });

  it('falls back to /kesfet for open redirects, traversal, control chars, and non-allowlisted paths', () => {
    const unsafe: unknown[] = [
      undefined,
      null,
      42,
      '',
      '/',
      '/giris',
      '/dogrula',
      'https://evil.example/kesfet',
      '//evil.example/kesfet',
      '/kesfet\\evil',
      '/kesfet#fragment',
      '/kesfet with space',
      '/kesfet%0aSet-Cookie:a=1',
      '/kesfet%0d',
      '/profil/../giris',
      '/profil/%2e%2e/giris',
      '/ilanlarim-evil',
      '/ilanlarim/../giris',
      '/ilanlarim/%2e%2e/giris',
      '//evil.example/ilanlarim',
      '/kesfet/%2f..',
      '/kesfet/%5cevil',
    ];
    for (const candidate of unsafe) {
      expect(safeReturnPath(candidate), String(candidate)).toBe('/kesfet');
    }
  });
});


describe('password boundaries', () => {
  it('rejects short passwords, injected properties and non-student login/recovery addresses', () => {
    const email = 'test@ogr.akdeniz.edu.tr';
    expect(passwordLoginBody.safeParse({ email, password: '123456789' }).success).toBe(false);
    expect(passwordLoginBody.safeParse({ email, password: '1234567890', role: 'ADMIN' }).success).toBe(false);
    expect(passwordSetupBody.safeParse({ newPassword: 'x'.repeat(129) }).success).toBe(false);
    expect(resetPasswordBody.safeParse({ email: 'test@gmail.com', otp: '123456', password: '1234567890' }).success).toBe(false);
    expect(passwordChangeBody.parse({ currentPassword: 'old-password-123', newPassword: 'new-password-456' })).toEqual({
      currentPassword: 'old-password-123',
      newPassword: 'new-password-456',
    });
    expect(
      passwordChangeBody.parse({
        currentPassword: 'old-password-123',
        newPassword: 'new-password-456',
        revokeOtherSessions: false,
      }),
    ).toEqual({
      currentPassword: 'old-password-123',
      newPassword: 'new-password-456',
      revokeOtherSessions: false,
    });
    expect(passwordChangeBody.safeParse({ currentPassword: '', newPassword: 'new-password-456' }).success).toBe(false);
    expect(passwordChangeBody.safeParse({ currentPassword: 'old-password-123', newPassword: 'short' }).success).toBe(false);
    expect(
      passwordChangeBody.safeParse({ currentPassword: 'old-password-123', newPassword: 'new-password-456', role: 'ADMIN' }).success,
    ).toBe(false);
  });
  it('exposes only the explicit password routes and keeps alternate account mutation paths closed', () => {
    for (const [path, operation] of [
      ['sign-in/email', 'login'],
      ['set-password', 'setup'],
      ['change-password', 'change-password'],
      ['email-otp/request-password-reset', 'reset-send'],
      ['email-otp/reset-password', 'reset-verify'],
    ]) {
      expect(authOperation('POST', new URL('https://example.invalid/api/auth/' + path))).toBe(operation);
    }
    for (const path of ['sign-up/email', 'change-email', 'reset-password', 'email-otp/check-verification-otp']) {
      expect(authOperation('POST', new URL('https://example.invalid/api/auth/' + path))).toBeUndefined();
    }
  });
});
