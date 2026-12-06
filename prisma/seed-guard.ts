/**
 * Demo data must never reach a real deployment (docs/AUDIT-2026-12.md F-01). Seeding is allowed only when
 *  - the target host is a loopback address and NODE_ENV is not "production" (the local development flow), or
 *  - ALLOW_DEMO_SEED=1 is set explicitly by the person running the command.
 * Host names such as "postgres" (the Coolify/Compose service name) are NOT a safe signal: they are the
 * production database host there. NODE_ENV=production is refused even with ALLOW_DEMO_SEED.
 */
export function assertDemoSeedAllowed(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL to the local development or test database.');
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo data with NODE_ENV=production.');
  }
  const host = new URL(url).hostname;
  const loopback = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  if (!loopback && env.ALLOW_DEMO_SEED !== '1') {
    throw new Error(
      `Refusing to seed demo data into host "${host}". Demo accounts include moderator/admin roles. ` +
        'Set ALLOW_DEMO_SEED=1 only for a disposable non-production database.',
    );
  }
  return url;
}
