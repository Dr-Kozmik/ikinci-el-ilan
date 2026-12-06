import { z } from 'zod';

export const CAMPUS_DOMAIN = 'ogr.akdeniz.edu.tr';
export const OTP_SECONDS = 300;
export const RESEND_SECONDS = 60;

export const campusEmail = z.string().trim().max(254)
  .regex(/^[\x21-\x7e]+$/)
  .transform(value => value.toLowerCase())
  .pipe(z.email())
  .refine(value => value.split('@')[1] === CAMPUS_DOMAIN, 'Üniversite e-postanı kullan.');

export const sendCodeBody = z.strictObject({ email: campusEmail, type: z.literal('sign-in') });
export const verifyCodeBody = z.strictObject({ email: campusEmail, otp: z.string().regex(/^\d{6}$/) });

const endpoints = new Map([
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
