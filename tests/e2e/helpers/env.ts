const DEFAULT_E2E_PORT = 3100;
const DEFAULT_E2E_DATABASE_URL =
  'postgresql://kampus:local-kampus-only@127.0.0.1:55432/kampus_e2e';
const ALLOWED_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'postgres']);
const FORBIDDEN_DB_NAMES = new Set(['kampus', 'kampus_test', 'postgres', 'template0', 'template1']);

export function getE2ePort(): number {
  const raw = process.env.E2E_PORT?.trim();
  if (!raw) return DEFAULT_E2E_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid E2E_PORT "${raw}". Expected an integer between 1024 and 65535.`);
  }
  return port;
}

export const E2E_PORT = getE2ePort();
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

export function getE2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL?.trim() || DEFAULT_E2E_DATABASE_URL;
  assertSafeE2eDatabaseUrl(url);
  return url;
}

export function assertSafeE2eDatabaseUrl(url: string): { host: string; database: string } {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run E2E database operations when NODE_ENV=production.');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('E2E_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('E2E_DATABASE_URL must use the postgresql:// protocol.');
  }

  const host = parsed.hostname;
  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    throw new Error(`E2E_DATABASE_URL host "${host}" is not an allowed local PostgreSQL host.`);
  }

  const database = parsed.pathname.replace(/^\/+/, '');
  if (!database || FORBIDDEN_DB_NAMES.has(database) || !database.endsWith('_e2e')) {
    throw new Error(
      `E2E_DATABASE_URL must target a dedicated *_e2e database (such as kampus_e2e), not "${database || '(empty)'}".`,
    );
  }

  if (process.env.DATABASE_URL?.trim() === url) {
    throw new Error('E2E_DATABASE_URL must not be identical to DATABASE_URL.');
  }
  if (process.env.INTEGRATION_DATABASE_URL?.trim() === url) {
    throw new Error('E2E_DATABASE_URL must not be identical to INTEGRATION_DATABASE_URL.');
  }

  return { host, database };
}
