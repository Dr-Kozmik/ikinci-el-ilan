import { describe, expect, it } from 'vitest';
import { assertDemoSeedAllowed } from '../../prisma/seed-guard';

const env = (url: string | undefined, extra: Record<string, string> = {}) =>
  ({ ...(url ? { DATABASE_URL: url } : {}), ...extra }) as NodeJS.ProcessEnv;

describe('assertDemoSeedAllowed (F-01)', () => {
  it('allows loopback hosts without opt-in', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      const url = `postgresql://kampus:x@${host}:55432/kampus`;
      expect(assertDemoSeedAllowed(env(url))).toBe(url);
    }
  });

  it('refuses the Compose/Coolify service host "postgres" and any remote host by default', () => {
    for (const host of ['postgres', 'postgres-test', 'db.internal.example', '10.0.0.5']) {
      expect(() => assertDemoSeedAllowed(env(`postgresql://kampus:x@${host}:5432/kampus`))).toThrow(/ALLOW_DEMO_SEED=1/);
    }
  });

  it('accepts a non-loopback host only with the explicit ALLOW_DEMO_SEED=1 opt-in', () => {
    const url = 'postgresql://kampus:x@postgres:5432/kampus';
    expect(assertDemoSeedAllowed(env(url, { ALLOW_DEMO_SEED: '1' }))).toBe(url);
    expect(() => assertDemoSeedAllowed(env(url, { ALLOW_DEMO_SEED: 'true' }))).toThrow(/Refusing/);
    expect(() => assertDemoSeedAllowed(env(url, { ALLOW_DEMO_SEED: '0' }))).toThrow(/Refusing/);
  });

  it('never runs with NODE_ENV=production, even with the opt-in or on loopback', () => {
    for (const url of ['postgresql://kampus:x@postgres:5432/kampus', 'postgresql://kampus:x@127.0.0.1:5432/kampus']) {
      expect(() => assertDemoSeedAllowed(env(url, { NODE_ENV: 'production', ALLOW_DEMO_SEED: '1' }))).toThrow(/NODE_ENV=production/);
    }
  });

  it('requires DATABASE_URL', () => {
    expect(() => assertDemoSeedAllowed(env(undefined))).toThrow(/DATABASE_URL/);
  });
});
