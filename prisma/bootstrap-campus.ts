import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { ensureCampusReference } from './campus-data';
import { ensureStarterForumCategories } from './forum-starter';

/**
 * Release-time bootstrap (safe for production): creates the campus row, its allowed e-mail domain and
 * the department/course catalogue and the starter forum categories if they are missing (existing rows are never changed). Creates NO accounts and NO listings, so it needs
 * no seed guard. Without the campus row every sign-in answers CAMPUS_UNAVAILABLE.
 *
 *   pnpm exec tsx prisma/bootstrap-campus.ts
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL.');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
try {
  const { universityId, departmentByCode, courseByCode } = await db.$transaction((tx) => ensureCampusReference(tx));
  const categories = await db.$transaction((tx) => ensureStarterForumCategories(tx, universityId));
  console.info(
    `Campus ${universityId} is ready (${departmentByCode.size} departments, ${courseByCode.size} courses, ${categories} new starter forum categories). No accounts were created.`,
  );
} finally {
  await db.$disconnect();
}
