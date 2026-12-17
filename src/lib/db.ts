import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '@/generated/prisma/client';

function createClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as typeof globalThis & { kampusPrisma?: PrismaClient };
export const db = globalForPrisma.kampusPrisma ?? createClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.kampusPrisma = db;
export { db as prisma };

/** Acquire before checking listing/offer state. Held until the caller's transaction ends. */
export async function lockListing(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE
  `;
  return rows.length === 1;
}

/** Acquire before checking/updating forum topic moderation or edit state. */
export async function lockForumTopic(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ForumTopic" WHERE id = ${id} FOR UPDATE
  `;
  return rows.length === 1;
}

/** Acquire before deciding a moderation submission inside the actor's campus. */
export async function lockModerationSubmission(
  tx: Prisma.TransactionClient,
  id: string,
  universityId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ModerationSubmission" WHERE id = ${id} AND "universityId" = ${universityId} FOR UPDATE
  `;
  return rows.length === 1;
}

/**
 * Pass all recipients together, inside the transaction that writes their events.
 * The increment holds the row lock through commit, including the first allocation.
 */
export async function allocateUserEventSequences(
  tx: Prisma.TransactionClient,
  userIds: readonly string[],
): Promise<Map<string, bigint>> {
  const sequences = new Map<string, bigint>();
  for (const userId of [...new Set(userIds)].sort()) {
    const [counter] = await tx.$queryRaw<{ lastSeq: bigint }[]>`
      INSERT INTO "UserEventCounter" ("userId", "lastSeq") VALUES (${userId}, 1)
      ON CONFLICT ("userId") DO UPDATE SET "lastSeq" = "UserEventCounter"."lastSeq" + 1
      RETURNING "lastSeq"
    `;
    sequences.set(userId, counter.lastSeq);
  }
  return sequences;
}
