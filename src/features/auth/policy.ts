import { z } from 'zod';

export const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';
export const OTP_SECONDS = 300;
export const RESEND_SECONDS = 60;

export const campusEmail = z
  .string({ error: 'Üniversite e-postanı gir.' })
  .trim()
  .min(1, 'Üniversite e-postanı gir.')
  .max(254, 'E-posta adresi en fazla 254 karakter olabilir.')
  .regex(/^[\x21-\x7e]+$/, 'Geçerli bir @ogr.akdeniz.edu.tr e-posta adresi gir.')
  .transform(value => value.toLowerCase())
  .pipe(z.email({ error: 'Geçerli bir @ogr.akdeniz.edu.tr e-posta adresi gir.' }))
  .refine(
    value => value.split('@')[1] === CAMPUS_DOMAIN,
    'Yalnızca @ogr.akdeniz.edu.tr uzantılı üniversite e-postanı kullan.',
  );

export const otpCode = z
  .string({ error: '6 haneli doğrulama kodunu gir.' })
  .trim()
  .regex(/^\d{6}$/, 'Doğrulama kodu 6 haneli rakam olmalı.');

export const sendCodeBody = z.strictObject({
  email: campusEmail,
  type: z.literal('sign-in', { error: 'Geçersiz doğrulama türü.' }),
});
export const verifyCodeBody = z.strictObject({ email: campusEmail, otp: otpCode });

export const password = z
  .string({ error: 'Şifreni gir.' })
  .min(10, 'Şifren en az 10 karakter olmalı.')
  .max(128, 'Şifren en fazla 128 karakter olabilir.');
export const passwordLoginBody = z.strictObject({ email: campusEmail, password });
export const passwordSetupBody = z.strictObject({ newPassword: password });
export const passwordChangeBody = z.strictObject({
  currentPassword: z
    .string({ error: 'Mevcut şifreni gir.' })
    .min(1, 'Mevcut şifreni gir.')
    .max(128, 'Mevcut şifren en fazla 128 karakter olabilir.'),
  newPassword: password,
  revokeOtherSessions: z
    .boolean({ error: 'Diğer oturumları kapatma seçeneği geçersiz.' })
    .optional(),
});
export const resetRequestBody = z.strictObject({ email: campusEmail });
export const resetPasswordBody = z.strictObject({ email: campusEmail, otp: otpCode, password });

const endpoints = new Map([
  ['POST /api/auth/sign-in/email', 'login'],
  ['POST /api/auth/set-password', 'setup'],
  ['POST /api/auth/change-password', 'change-password'],
  ['POST /api/auth/email-otp/request-password-reset', 'reset-send'],
  ['POST /api/auth/email-otp/reset-password', 'reset-verify'],
  ['POST /api/auth/email-otp/send-verification-otp', 'send'],
  ['POST /api/auth/sign-in/email-otp', 'verify'],
  ['GET /api/auth/get-session', 'session'],
  ['POST /api/auth/sign-out', 'logout'],
] as const);

export function authOperation(method: string, url: URL) {
  if (url.search) return undefined;
  for (const [route, operation] of endpoints) {
    if (route === method + ' ' + url.pathname) return operation;
  }
}

export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !/^\/(?:kesfet|ilan|ilanlarim|mesajlar|kaydedilenler|profil|bildirimler|ayarlar|forum|yonetim)(?:\/|\?|$)/.test(value)
    || /[\\\x00-\x20\x7f#]/.test(value) || /%(?:2e|2f|5c|0[ad])/i.test(value)) return '/kesfet';
  const url = new URL(value, 'https://campus.invalid');
  return url.origin === 'https://campus.invalid' && !value.split('?')[0].split('/').includes('..')
    ? url.pathname + url.search : '/kesfet';
}
