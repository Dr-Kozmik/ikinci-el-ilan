import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const delivered = vi.hoisted(() => [] as { email: string; otp: string; purpose: string }[]);
vi.mock('@/lib/mail', () => ({
  sendCampusCode: async (email: string, otp: string, purpose: string) => {
    delivered.push({ email, otp, purpose });
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

const url = process.env.INTEGRATION_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) {
  throw new Error('An isolated test database is required');
}
process.env.DATABASE_URL = url;
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.BETTER_AUTH_SECRET = 'engineering-departments-test-secret-at-least-32-chars';
process.env.AUTH_TRUSTED_IP_HEADER = 'x-test-ip';

const { db } = await import('@/lib/db');
const { handleAuthRequest } = await import('@/lib/auth');
const { AppError } = await import('@/lib/errors');
const { createProfile, getDepartments, updateProfile } = await import('@/features/profiles/service');
const { ensureCampusReference } = await import('../../prisma/campus-data');

const run = randomUUID().slice(0, 8);
const secret = 'Engineering department test password 123!';
const emails = [
  `eng-a-${run}@ogr.akdeniz.edu.tr`,
  `eng-b-${run}@ogr.akdeniz.edu.tr`,
  `eng-legacy-${run}@ogr.akdeniz.edu.tr`,
];

const EXPECTED_ENGINEERING_DEPARTMENTS = [
  'Bilgisayar Mühendisliği',
  'Biyomedikal Mühendisliği',
  'Çevre Mühendisliği',
  'Elektrik-Elektronik Mühendisliği',
  'Gıda Mühendisliği',
  'İnşaat Mühendisliği',
  'Jeoloji Mühendisliği',
  'Makine Mühendisliği',
  'Malzeme Bilimi ve Mühendisliği',
  'Yapay Zeka ve Veri Mühendisliği',
];

let departmentByCode = new Map<string, string>();
let campusId = '';
let otherCampusId = '';
let otherCampusDeptId = '';
let ipCounter = 0;
let createdCampusDomain = false;
let createdCampus = false;

const authHeaders = (session = '') =>
  new Headers({
    origin: 'http://localhost:3000',
    'content-type': 'application/json',
    cookie: session,
    'x-test-ip': `198.51.100.${++ipCounter}`,
  });

async function authPost(path: string, body: unknown = {}, session = '') {
  return handleAuthRequest(
    new Request('http://localhost:3000/api/auth/' + path, {
      method: 'POST',
      headers: authHeaders(session),
      body: JSON.stringify(body),
    }),
  );
}

function extractCookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

async function createVerifiedSession(email: string, withPassword = true) {
  const send = await authPost('email-otp/send-verification-otp', { email, type: 'sign-in' });
  expect(send.status).toBe(200);
  const otp = delivered.at(-1)!.otp;
  const verify = await authPost('sign-in/email-otp', { email, otp });
  expect(verify.status).toBe(200);
  const cookie = extractCookies(verify);
  if (withPassword) {
    const pw = await authPost('set-password', { newPassword: secret }, cookie);
    expect(pw.status).toBe(200);
  }
  return authHeaders(cookie);
}

async function expectInvalidDepartment(promise: Promise<unknown>) {
  try {
    await promise;
    expect.unreachable('Expected INVALID_DEPARTMENT AppError');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as InstanceType<typeof AppError>).code).toBe('INVALID_DEPARTMENT');
    expect((error as InstanceType<typeof AppError>).status).toBe(400);
    expect((error as InstanceType<typeof AppError>).message).toBe(
      'Mühendislik Fakültesi bölümlerinden geçerli bir bölüm seç.',
    );
  }
}

beforeAll(async () => {
  // Other suites create the same campus domain themselves: remember what existed so cleanup restores it.
  createdCampusDomain = !(await db.universityDomain.findUnique({ where: { domain: 'ogr.akdeniz.edu.tr' } }));
  createdCampus = !(await db.university.findUnique({ where: { slug: 'akdeniz' } }));
  const ref = await db.$transaction((tx) => ensureCampusReference(tx));
  campusId = ref.universityId;
  departmentByCode = ref.departmentByCode;

  // Ensure another campus with an engineering department exists to verify cross-campus rejection.
  const otherUniversity = await db.university.create({
    data: {
      slug: `other-campus-${run}`,
      name: 'Diğer Üniversite',
      departments: {
        create: {
          code: 'BM',
          name: 'Bilgisayar Mühendisliği',
          isEngineering: true,
        },
      },
    },
    include: { departments: true },
  });
  otherCampusId = otherUniversity.id;
  otherCampusDeptId = otherUniversity.departments[0]!.id;
});

afterAll(async () => {
  await db.verification.deleteMany({ where: { identifier: { contains: run } } });
  await db.user.deleteMany({ where: { email: { in: emails } } });
  if (otherCampusId) {
    await db.department.deleteMany({ where: { universityId: otherCampusId } });
    await db.university.deleteMany({ where: { id: otherCampusId } });
  }
  if (createdCampusDomain) await db.universityDomain.deleteMany({ where: { domain: 'ogr.akdeniz.edu.tr' } });
  if (createdCampus && campusId) {
    await db.profile.deleteMany({ where: { universityId: campusId } });
    await db.courseAlias.deleteMany({ where: { course: { universityId: campusId } } });
    await db.course.deleteMany({ where: { universityId: campusId } });
    await db.department.deleteMany({ where: { universityId: campusId } });
    await db.university.deleteMany({ where: { id: campusId } });
  }
  await db.$disconnect();
});

describe('Akdeniz Engineering Faculty departments (isEngineering)', () => {
  it('lists exactly the 10 Akdeniz Engineering departments in Turkish order without MAT or KIM', async () => {
    const headers = await createVerifiedSession(emails[0]!);
    const departments = await getDepartments(headers);

    expect(departments).toHaveLength(10);
    expect(departments.map((d) => d.name)).toEqual(EXPECTED_ENGINEERING_DEPARTMENTS);
    expect(departments.map((d) => d.name)).not.toContain('Matematik');
    expect(departments.map((d) => d.name)).not.toContain('Kimya');
    expect(departments.map((d) => d.id)).not.toContain(departmentByCode.get('MAT'));
    expect(departments.map((d) => d.id)).not.toContain(departmentByCode.get('KIM'));
    expect(departments.map((d) => d.id)).not.toContain(otherCampusDeptId);

    // createProfile rejects MAT, KIM, cross-campus, and unknown IDs with 400 INVALID_DEPARTMENT.
    const matId = departmentByCode.get('MAT')!;
    const kimId = departmentByCode.get('KIM')!;
    await expectInvalidDepartment(
      createProfile({ displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: matId }, headers),
    );
    await expectInvalidDepartment(
      createProfile({ displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: kimId }, headers),
    );
    await expectInvalidDepartment(
      createProfile({ displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: otherCampusDeptId }, headers),
    );
    await expectInvalidDepartment(
      createProfile({ displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: 'nonexistent-dept-id' }, headers),
    );

    // createProfile succeeds with an engineering department ID.
    const bmId = departmentByCode.get('BM')!;
    const created = await createProfile(
      { displayName: 'Deniz Kaya', avatar: 'CAT', departmentId: bmId },
      headers,
    );
    expect(created.departmentId).toBe(bmId);
    expect(created.department?.name).toBe('Bilgisayar Mühendisliği');

    // updateProfile rejects MAT, KIM, cross-campus, and unknown IDs with 400 INVALID_DEPARTMENT.
    await expectInvalidDepartment(updateProfile({ departmentId: matId }, headers));
    await expectInvalidDepartment(updateProfile({ departmentId: kimId }, headers));
    await expectInvalidDepartment(updateProfile({ departmentId: otherCampusDeptId }, headers));
    await expectInvalidDepartment(updateProfile({ departmentId: 'nonexistent-dept-id' }, headers));

    // updateProfile succeeds with another engineering department and with null.
    const yzvmId = departmentByCode.get('YZVM')!;
    const updated = await updateProfile({ departmentId: yzvmId }, headers);
    expect(updated.departmentId).toBe(yzvmId);
    expect(updated.department?.name).toBe('Yapay Zeka ve Veri Mühendisliği');

    const cleared = await updateProfile({ departmentId: null }, headers);
    expect(cleared.departmentId).toBeNull();
    expect(cleared.department).toBeNull();
  });

  it('allows createProfile with departmentId: null', async () => {
    const headers = await createVerifiedSession(emails[1]!);
    const created = await createProfile(
      { displayName: 'Ece Aydın', avatar: 'OWL', departmentId: null },
      headers,
    );
    expect(created.departmentId).toBeNull();
    expect(created.department).toBeNull();
  });

  it('allows legacy profiles with a non-engineering department to update other fields without breaking', async () => {
    const matId = departmentByCode.get('MAT')!;
    const legacyEmail = emails[2]!;
    const user = await db.user.create({
      data: {
        email: legacyEmail,
        emailVerified: true,
        name: 'Legacy User',
        profile: {
          create: {
            universityId: campusId,
            departmentId: matId,
            displayName: 'L**** U****',
            emailVerifiedAt: new Date(),
          },
        },
      },
    });
    expect(user.id).toBeTruthy();

    const headers = await createVerifiedSession(legacyEmail, false);
    const bioUpdated = await updateProfile({ bio: 'Ders notları paylaşıyorum.' }, headers);
    expect(bioUpdated.bio).toBe('Ders notları paylaşıyorum.');
    expect(bioUpdated.departmentId).toBe(matId);

    const cleared = await updateProfile({ departmentId: null }, headers);
    expect(cleared.departmentId).toBeNull();
  });
});
