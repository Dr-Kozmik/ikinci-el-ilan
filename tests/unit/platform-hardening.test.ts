import { describe, expect, it } from 'vitest';
import { isBanActive, isBanExpired } from '@/features/auth/ban';
import { logStartupWarnings, startupWarnings } from '@/features/auth/startup-checks';
import { AppError } from '@/lib/errors';
import { limitedFormData, readBodyLimited } from '@/lib/http';
import { maxListingImageBytes, listingImageTooLargeMessage } from '@/features/listings/contracts';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import config from '../../next.config';

const now = new Date('2026-12-06T12:00:00Z');

describe('temporary bans', () => {
  it('is banned while bannedUntil is in the future or empty, and expires on its own', () => {
    expect(isBanActive({ banned: false, bannedUntil: null }, now)).toBe(false);
    expect(isBanActive({ banned: true, bannedUntil: null }, now)).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date('2026-12-07T00:00:00Z') }, now)).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date('2026-12-06T12:00:00Z') }, now)).toBe(false);
    expect(isBanActive({ banned: true, bannedUntil: new Date('2026-12-01T00:00:00Z') }, now)).toBe(false);
    expect(isBanExpired({ banned: true, bannedUntil: new Date('2026-12-01T00:00:00Z') }, now)).toBe(true);
    expect(isBanExpired({ banned: true, bannedUntil: null }, now)).toBe(false);
  });
});

describe('startup warnings (F-06)', () => {
  it('warns only in production without AUTH_TRUSTED_IP_HEADER', () => {
    expect(startupWarnings({ NODE_ENV: 'production' })).toHaveLength(1);
    expect(startupWarnings({ NODE_ENV: 'production', AUTH_TRUSTED_IP_HEADER: ' ' })).toHaveLength(1);
    expect(startupWarnings({ NODE_ENV: 'production', AUTH_TRUSTED_IP_HEADER: 'x-real-ip' })).toHaveLength(0);
    expect(startupWarnings({ NODE_ENV: 'development' })).toHaveLength(0);
    const lines: string[] = [];
    expect(logStartupWarnings({ NODE_ENV: 'production' }, (l) => lines.push(l))).toBe(1);
    expect(lines[0]).toContain('AUTH_TRUSTED_IP_HEADER');
  });
});

function chunked(bytes: number, chunk = 64 * 1024) {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= bytes) return controller.close();
      const size = Math.min(chunk, bytes - sent);
      sent += size;
      controller.enqueue(new Uint8Array(size));
    },
  });
}

describe('body limit without Content-Length (F-03)', () => {
  const limit = maxListingImageBytes + 1024;
  it('rejects an oversized streamed body with 413 and the 8 MB message', async () => {
    const request = new Request('http://x.test/upload', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=a' },
      body: chunked(limit + 200_000),
      duplex: 'half',
    } as RequestInit);
    expect(request.headers.get('content-length')).toBeNull();
    const error = await limitedFormData(request, limit, listingImageTooLargeMessage, 'IMAGE_TOO_LARGE').catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(413);
    expect(error.message).toContain('8 MB');
  });

  it('rejects a declared oversize and accepts small bodies', async () => {
    const big = new Request('http://x.test/', { method: 'POST', headers: { 'content-length': String(limit + 1) }, body: 'x' });
    await expect(readBodyLimited(big, limit, 'm')).rejects.toMatchObject({ status: 413 });
    const ok = new Request('http://x.test/', { method: 'POST', body: 'hello' });
    expect((await readBodyLimited(ok, limit, 'm')).toString()).toBe('hello');
  });

  it('parses a real multipart body within the limit', async () => {
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array(1000)], { type: 'image/png' }), 'a.png');
    const source = new Request('http://x.test/', { method: 'POST', body: form });
    const parsed = await limitedFormData(source, limit, 'm');
    expect((parsed.get('file') as Blob).size).toBe(1000);
  });
});

describe('crawler surface (F-18, F-25)', () => {
  it('robots blocks every member route and sitemap lists only the 8 static public pages', () => {
    const expectedPublicPaths = [
      '/',
      '/hakkimizda',
      '/nasil-calisir',
      '/sss',
      '/iletisim',
      '/topluluk-kurallari',
      '/gizlilik',
      '/kullanim-kosullari',
    ];
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    const allow = ([] as string[]).concat(rule.allow ?? []);
    for (const path of ['/api/', '/kesfet', '/ilan', '/mesajlar', '/forum', '/yonetim', '/profil', '/bildirimler']) {
      expect(disallow).toContain(path);
    }
    for (const path of ['/$', ...expectedPublicPaths.slice(1)]) {
      expect(allow).toContain(path);
    }
    const entries = sitemap();
    expect(entries).toHaveLength(expectedPublicPaths.length);
    const paths = entries.map((entry) => new URL(entry.url).pathname);
    expect(paths).toEqual(expectedPublicPaths);
    for (const path of paths) {
      expect(path).not.toMatch(/^\/(ilan|forum)(\/|$)/);
    }
  });
});

describe('security headers (F-07)', () => {
  it('ships CSP, COOP and frame protection on every path', async () => {
    const [entry] = await config.headers!();
    const map = Object.fromEntries(entry.headers.map((h) => [h.key, h.value]));
    expect(map['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(map['Content-Security-Policy']).toContain("default-src 'self'");
    expect(map['Content-Security-Policy']).toContain("object-src 'none'");
    expect(map['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(map['X-Frame-Options']).toBe('DENY');
  });
});
