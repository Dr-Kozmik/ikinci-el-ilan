import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Content-Security-Policy (docs/AUDIT-2026-12.md F-07).
 *
 * Nonce-less on purpose: Next.js emits inline bootstrap scripts (`self.__next_f.push(...)`) that a
 * nonce-less policy can only allow with 'unsafe-inline'. Everything else is locked to the same origin:
 * no third-party scripts, fonts, frames or XHR targets exist (photos are served by /api/images, the live
 * stream is same-origin SSE), so connect/img/font/media stay at 'self'. A stricter nonce policy needs a
 * proxy.ts that forces dynamic rendering for every route and is a follow-up (see docs/ARCHITECTURE.md).
 * React needs 'unsafe-eval' in development only (stack reconstruction); production never uses eval.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Content-Security-Policy', value: csp },
  // Browsers ignore HSTS on plain http, so local http://localhost keeps working; production sits behind https.
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }]),
];

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
export default config;
