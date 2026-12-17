import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

/**
 * Bulk-approves legacy non-DRAFT listings (ACTIVE / RESERVED / SOLD) that were moved to PENDING
 * by migration 20261217000200_mandatory_moderation.
 *
 * Defaults to --dry-run (reads and prints matched listings without mutating anything).
 * Pass --apply only after explicit owner approval.
 */

function parseArgs(argv: readonly string[]): { apply: boolean } {
  let apply = false;
  for (const arg of argv) {
    if (arg === '--dry-run') {
      apply = false;
    } else if (arg === '--apply') {
      apply = true;
    } else if (arg === '--help' || arg === '-h') {
      console.info(
        'Usage: pnpm exec tsx scripts/grandfather-approve-listings.ts [--dry-run | --apply]\n' +
          'Defaults to --dry-run (prints PENDING ACTIVE/RESERVED/SOLD listings without updating).',
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument "${arg}". Supported flags: --dry-run (default), --apply.`);
    }
  }
  return { apply };
}

async function main() {
  const { apply } = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL must be set.');
  }

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const candidates = await db.listing.findMany({
      where: {
        moderationStatus: 'PENDING',
        status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        universityId: true,
        title: true,
        status: true,
        createdAt: true,
        submissions: {
          where: { decision: 'PENDING', kind: 'INITIAL' },
          select: { id: true, revision: true },
        },
      },
    });

    console.info(
      `[grandfather-approve-listings] Mode: ${apply ? 'APPLY' : 'DRY-RUN'} | Matched listings: ${candidates.length}`,
    );

    for (const item of candidates) {
      console.info(
        `  - ${item.id} | status=${item.status} | createdAt=${item.createdAt.toISOString()} | pendingSubmissions=${item.submissions.length} | "${item.title}"`,
      );
    }

    if (!apply) {
      console.info('[grandfather-approve-listings] Dry-run complete. Re-run with --apply to approve these listings.');
      return;
    }

    if (candidates.length === 0) {
      console.info('[grandfather-approve-listings] Nothing to update.');
      return;
    }

    const now = new Date();
    const approvedCount = await db.$transaction(async (tx) => {
      let count = 0;
      for (const item of candidates) {
        const updated = await tx.listing.updateMany({
          where: {
            id: item.id,
            moderationStatus: 'PENDING',
            status: { in: ['ACTIVE', 'RESERVED', 'SOLD'] },
          },
          data: {
            moderationStatus: 'APPROVED',
            publishedAt: item.createdAt,
            moderatedAt: now,
          },
        });
        if (updated.count === 0) continue;

        await tx.moderationSubmission.updateMany({
          where: {
            listingId: item.id,
            decision: 'PENDING',
            kind: 'INITIAL',
          },
          data: {
            decision: 'APPROVED',
            decidedAt: now,
            internalNote: 'Grandfathered via scripts/grandfather-approve-listings.ts',
          },
        });

        await tx.auditLog.create({
          data: {
            universityId: item.universityId,
            actorId: null,
            action: 'APPROVE_LISTING',
            targetType: 'LISTING',
            targetId: item.id,
            reason: 'Mevcut ilanların toplu onayı (grandfather script)',
            meta: { source: 'scripts/grandfather-approve-listings.ts', previousStatus: item.status },
          },
        });
        count += 1;
      }
      return count;
    });

    console.info(`[grandfather-approve-listings] Approved ${approvedCount} listing(s).`);
  } finally {
    await db.$disconnect();
  }
}

await main();
