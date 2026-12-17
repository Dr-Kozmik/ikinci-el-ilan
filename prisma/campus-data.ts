import type { Prisma } from '../src/generated/prisma/client';

/**
 * Campus reference data (campus row, allowed e-mail domain, departments, courses and search aliases).
 * It contains no accounts, listings or other personal data, so it is safe for a real deployment:
 * prisma/bootstrap-campus.ts applies it on every release, prisma/seed.ts (demo, guarded) reuses it.
 */
export type SeedDepartment = {
  code: string;
  name: string;
  isEngineering: boolean;
};

export type SeedCourse = {
  code: string;
  departmentCode: string;
  name: string;
  aliases: readonly string[];
};

export const DEPARTMENTS: readonly SeedDepartment[] = [
  { code: 'MAK', name: 'Makine Mühendisliği', isEngineering: true },
  { code: 'BM', name: 'Bilgisayar Mühendisliği', isEngineering: true },
  { code: 'MAT', name: 'Matematik', isEngineering: false },
  { code: 'KIM', name: 'Kimya', isEngineering: false },
  // Akdeniz Üniversitesi Mühendislik Fakültesi resmî bölüm kataloğu (muhendislik.akdeniz.edu.tr)
  { code: 'BYM', name: 'Biyomedikal Mühendisliği', isEngineering: true },
  { code: 'CEV', name: 'Çevre Mühendisliği', isEngineering: true },
  { code: 'EEM', name: 'Elektrik-Elektronik Mühendisliği', isEngineering: true },
  { code: 'GID', name: 'Gıda Mühendisliği', isEngineering: true },
  { code: 'INS', name: 'İnşaat Mühendisliği', isEngineering: true },
  { code: 'JEO', name: 'Jeoloji Mühendisliği', isEngineering: true },
  { code: 'MBM', name: 'Malzeme Bilimi ve Mühendisliği', isEngineering: true },
  { code: 'YZVM', name: 'Yapay Zeka ve Veri Mühendisliği', isEngineering: true },
];

export const COURSES: readonly SeedCourse[] = [
  {
    code: 'MAK-202',
    departmentCode: 'MAK',
    name: 'Termodinamik II',
    aliases: ['termo 2', 'termodinamik 2'],
  },
  {
    code: 'MAK-201',
    departmentCode: 'MAK',
    name: 'Mukavemet I',
    aliases: ['mukavemet 1', 'mukavemet'],
  },
  {
    code: 'MAK-301',
    departmentCode: 'MAK',
    name: 'Akışkanlar Mekaniği',
    aliases: ['akiskanlar', 'akışkanlar mekaniği'],
  },
  {
    code: 'MAT-104',
    departmentCode: 'MAT',
    name: 'Lineer Cebir',
    aliases: ['lineer cebir', 'lineer'],
  },
  {
    code: 'BM-204',
    departmentCode: 'BM',
    name: 'Veri Yapıları ve Algoritmalar',
    aliases: ['veri yapilari', 'veri yapıları', 'algoritmalar'],
  },
  {
    code: 'KIM-101',
    departmentCode: 'KIM',
    name: 'Genel Kimya I',
    aliases: ['genel kimya 1', 'kimya 1'],
  },
];

export const CAMPUS = {
  slug: 'akdeniz',
  name: 'Akdeniz Üniversitesi (örnek kampüs)',
  domain: 'ogr.akdeniz.edu.tr',
} as const;

/** Idempotent; never overwrites rows an operator edited. Call inside a transaction. */
export async function ensureCampusReference(tx: Prisma.TransactionClient) {
  // Serialize simultaneous runs without changing existing fixture edits.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(627415001)`;

  const university = await tx.university.upsert({
    where: { slug: CAMPUS.slug },
    create: { slug: CAMPUS.slug, name: CAMPUS.name },
    update: {},
  });
  const universityId = university.id;
  const allowed = await tx.universityDomain.upsert({
    where: { domain: CAMPUS.domain },
    create: { universityId, domain: CAMPUS.domain },
    update: {},
  });
  if (allowed.universityId !== universityId) {
    throw new Error('Campus domain belongs to another campus.');
  }

  const departmentByCode = new Map<string, string>();
  for (const dept of DEPARTMENTS) {
    const row = await tx.department.upsert({
      where: { universityId_code: { universityId, code: dept.code } },
      create: { universityId, code: dept.code, name: dept.name, isEngineering: dept.isEngineering },
      update: dept.isEngineering ? { isEngineering: true } : {},
    });
    departmentByCode.set(dept.code, row.id);
  }

  const courseByCode = new Map<string, string>();
  for (const course of COURSES) {
    const departmentId = departmentByCode.get(course.departmentCode) ?? null;
    const row = await tx.course.upsert({
      where: { universityId_code: { universityId, code: course.code } },
      create: { universityId, departmentId, code: course.code, name: course.name },
      update: {},
    });
    courseByCode.set(course.code, row.id);
    await tx.courseAlias.createMany({
      data: course.aliases.map((alias) => ({ courseId: row.id, alias })),
      skipDuplicates: true,
    });
  }
  return { universityId, departmentByCode, courseByCode };
}
