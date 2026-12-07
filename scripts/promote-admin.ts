import 'dotenv/config';
import { userInfo } from 'node:os';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { writeAudit } from '../src/lib/audit';

/**
 * Operator tool: grant the ADMIN (or MODERATOR) role to an existing member. This is the only supported
 * way to create the first administrator on a real deployment (demo accounts are never seeded there).
 *
 *   pnpm exec tsx --conditions=react-server scripts/promote-admin.ts --email you@ogr.akdeniz.edu.tr
 *   pnpm exec tsx --conditions=react-server scripts/promote-admin.ts --email you@ogr.akdeniz.edu.tr --apply
 *   pnpm exec tsx --conditions=react-server scripts/promote-admin.ts --email x@ogr.akdeniz.edu.tr --role MODERATOR --apply
 *
 * Without --apply it only prints what would change. The person must already have signed in once (OTP) and
 * completed their profile. The change and its AuditLog row (actorId null, meta.source = CLI) commit together.
 */
const USAGE =
  'Usage: tsx --conditions=react-server scripts/promote-admin.ts --email <address> [--role ADMIN|MODERATOR] [--apply]';

function parseArgs(argv: readonly string[]) {
  let email = '';
  let role: 'ADMIN' | 'MODERATOR' = 'ADMIN';
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email') email = (argv[++i] ?? '').trim().toLowerCase();
    else if (arg.startsWith('--email=')) email = arg.slice(8).trim().toLowerCase();
    else if (arg === '--role') {
      const value = argv[++i];
      if (value !== 'ADMIN' && value !== 'MODERATOR') throw new Error(`--role must be ADMIN or MODERATOR. ${USAGE}`);
      role = value;
    } else if (arg === '--apply') apply = true;
    else if (arg === '--help' || arg === '-h') {
      console.info(USAGE);
      process.exit(0);
    } else throw new Error(`Unknown argument "${arg}". ${USAGE}`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Pass the member's e-mail with --email. ${USAGE}`);
  return { email, role, apply };
}

const { email, role, apply } = parseArgs(process.argv.slice(2));
const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('Set DATABASE_URL to the target database.');
const target = new URL(url);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, role: true, banned: true, emailVerified: true, profile: { select: { universityId: true, displayName: true } } },
  });
  if (!user) throw new Error('No such member. They must sign in once (e-mail OTP) before they can be promoted.');
  if (!user.emailVerified) throw new Error('E-mail address is not verified.');
  if (user.banned) throw new Error('Member is banned; lift the ban first.');
  if (!user.profile) throw new Error('Member has no profile yet. Ask them to finish profile setup first.');
  if (user.role === role) {
    console.info(`Nothing to do: ${email} already has role ${role}.`);
  } else if (user.role === 'ADMIN' && role === 'MODERATOR') {
    throw new Error('Refusing to demote an ADMIN with this script.');
  } else {
    console.info(
      `${apply ? 'Applying' : 'Dry run'}: ${email} (${user.profile.displayName}) ${user.role} -> ${role} on ` +
        `${target.hostname}${target.pathname}`,
    );
    if (apply) {
      await db.$transaction(async (tx) => {
        const changed = await tx.user.updateMany({ where: { id: user.id, role: user.role }, data: { role } });
        if (changed.count !== 1) throw new Error('Role changed concurrently; run the command again.');
        await writeAudit(tx, {
          universityId: user.profile!.universityId,
          actorId: null,
          action: 'PROMOTE_ROLE_CLI',
          targetType: 'USER',
          targetId: user.id,
          reason: 'Role granted from the operator CLI.',
          meta: { source: 'scripts/promote-admin.ts', from: user.role, to: role, operator: userInfo().username },
        });
      });
      console.info('Done. The role is read from the database on every request, so it applies immediately.');
    } else {
      console.info('Re-run with --apply to make this change.');
    }
  }
} finally {
  await db.$disconnect();
}
