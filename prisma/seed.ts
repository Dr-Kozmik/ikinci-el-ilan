import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL to the local development or test database.');
const host = new URL(url).hostname;
if (process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1', '[::1]', 'postgres', 'postgres-test'].includes(host)) {
  throw new Error('Campus fixtures require a local development or test database.');
}
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  await db.$transaction(async (tx) => {
    // Serialize simultaneous seed runs without changing existing fixture edits.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(627415001)`;
    const university = await tx.university.upsert({
      where: { slug: 'akdeniz' },
      create: { slug: 'akdeniz', name: 'Akdeniz Üniversitesi (örnek kampüs)' },
      update: {},
    });
    const universityId = university.id;
    const domain = 'ogr.akdeniz.edu.tr';
    const allowed = await tx.universityDomain.upsert({
      where: { domain },
      create: { universityId, domain },
      update: {},
    });
    if (allowed.universityId !== universityId) throw new Error('Seed domain belongs to another campus.');

    const department = await tx.department.upsert({
      where: { universityId_code: { universityId, code: 'MAK' } },
      create: { universityId, code: 'MAK', name: 'Makine Mühendisliği' },
      update: {},
    });
    const course = await tx.course.upsert({
      where: { universityId_code: { universityId, code: 'MAK-202' } },
      create: { universityId, departmentId: department.id, code: 'MAK-202', name: 'Termodinamik II' },
      update: {},
    });
    await tx.courseAlias.createMany({
      data: ['termo 2', 'termodinamik 2'].map((alias) => ({ courseId: course.id, alias })),
      skipDuplicates: true,
    });
    for (const letter of ['A', 'B', 'C']) {
      const name = `Deneme Öğrenci ${letter}`;
      const email = `campus-fixture-${letter.toLowerCase()}@example.invalid`;
      const user = await tx.user.upsert({
        where: { email },
        create: { name, email },
        update: {},
      });
      await tx.profile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, universityId, departmentId: department.id, displayName: name },
        update: {},
      });
    }
  });
  console.info('Local campus, course aliases and three synthetic profiles are ready.');
} finally {
  await db.$disconnect();
}
