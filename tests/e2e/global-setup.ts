import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { assertSafeE2eDatabaseUrl, getE2eDatabaseUrl } from './helpers/env';

function localBin(name: string): string {
  return path.resolve(process.cwd(), 'node_modules', '.bin', name);
}

function quoteIdent(ident: string): string {
  return `"${ident.replaceAll('"', '""')}"`;
}

export default async function globalSetup(): Promise<void> {
  const e2eDatabaseUrl = getE2eDatabaseUrl();
  const { database: expectedDb } = assertSafeE2eDatabaseUrl(e2eDatabaseUrl);

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: e2eDatabaseUrl,
  };

  console.info(`[e2e globalSetup] Applying migrations to ${expectedDb}...`);
  execFileSync(localBin('prisma'), ['migrate', 'deploy'], {
    env: childEnv,
    stdio: 'inherit',
  });

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: e2eDatabaseUrl }),
  });

  try {
    const [{ current_database: actualDb }] = await db.$queryRaw<
      { current_database: string }[]
    >`SELECT current_database()`;
    if (actualDb !== expectedDb || !actualDb.endsWith('_e2e')) {
      throw new Error(
        `Safety check failed: connected to "${actualDb}", expected dedicated E2E database "${expectedDb}".`,
      );
    }

    const tables = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename <> '_prisma_migrations'
      ORDER BY tablename
    `;

    if (tables.length > 0) {
      const tableList = tables.map((t) => `"public".${quoteIdent(t.tablename)}`).join(', ');
      console.info(
        `[e2e globalSetup] Truncating ${tables.length} application tables in ${actualDb}...`,
      );
      await db.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await db.$disconnect();
  }

  console.info(`[e2e globalSetup] Seeding ${expectedDb}...`);
  execFileSync(localBin('tsx'), ['--conditions=react-server', 'prisma/seed.ts'], {
    env: childEnv,
    stdio: 'inherit',
  });
}
