import 'server-only';
import { hasPassword, requireVerifiedIdentity } from '@/lib/auth';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requireActor } from '@/lib/permissions';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { profileInput, profilePatch } from './contracts';

const projection = {
  displayName: true,
  avatar: true,
  photoId: true,
  photoStatus: true,
  departmentId: true,
  department: { select: { name: true } },
  university: { select: { name: true } },
  studentStatus: true,
  classYear: true,
  bio: true,
  createdAt: true,
} as const;

function toProfileDTO<T extends { createdAt: Date }>(row: T, completedSharesCount: number) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    completedSharesCount,
  };
}

async function countCompletedShares(userId: string, universityId: string) {
  return db.listing.count({
    where: { sellerId: userId, universityId, moderationStatus: 'APPROVED', status: 'SOLD' },
  });
}

export async function getProfile(headers?: Headers) {
  const { userId, universityId } = await requireVerifiedIdentity(headers);
  const row = await db.profile.findFirst({ where: { userId, universityId, emailVerifiedAt: { not: null } }, select: projection });
  if (!row) return null;
  const completedSharesCount = await countCompletedShares(userId, universityId);
  return toProfileDTO(row, completedSharesCount);
}

export async function getDepartments(headers?: Headers) {
  const { universityId } = await requireVerifiedIdentity(headers);
  const rows = await db.department.findMany({
    where: { universityId, isEngineering: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

async function validateDepartment(universityId: string, departmentId?: string | null) {
  if (!departmentId) return;
  const department = await db.department.findFirst({
    where: { id: departmentId, universityId, isEngineering: true },
    select: { id: true },
  });
  if (!department) {
    throw new AppError('INVALID_DEPARTMENT', 'Mühendislik Fakültesi bölümlerinden geçerli bir bölüm seç.', 400);
  }
}

export async function createProfile(input: unknown, headers?: Headers) {
  const { userId, universityId } = await requireVerifiedIdentity(headers);
  if (!(await hasPassword(userId))) throw new AppError('PASSWORD_REQUIRED', 'Önce giriş şifreni oluştur.', 403);
  const data = profileInput.parse(input);
  await validateDepartment(universityId, data.departmentId);
  try {
    const row = await db.profile.create({ data: { ...data, userId, universityId, emailVerifiedAt: new Date() }, select: projection });
    return toProfileDTO(row, 0);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'P2002') {
      throw new AppError('PROFILE_EXISTS', 'Profilin zaten var.', 409);
    }
    throw error;
  }
}

export async function updateProfile(input: unknown, headers?: Headers) {
  const { userId, universityId } = await requireActor(headers);
  const parsed = profilePatch.parse(input);
  await enforceRateLimit(RATE_LIMITS.profileUpdate, userId);
  await validateDepartment(universityId, parsed.departmentId);

  const data = { ...parsed };
  if (data.studentStatus === 'GRADUATE' || data.studentStatus === null) {
    data.classYear = null;
  } else if (data.classYear != null && data.studentStatus !== 'STUDENT') {
    const existing = await db.profile.findFirst({
      where: { userId, universityId, emailVerifiedAt: { not: null } },
      select: { studentStatus: true },
    });
    if (existing?.studentStatus === 'GRADUATE') {
      throw new AppError(
        'INVALID_CLASS_YEAR',
        'Mezun durumunda sınıf bilgisi seçilemez. Önce öğrenci durumunu seç.',
        400,
      );
    }
  }

  const [row, completedSharesCount] = await Promise.all([
    db.profile.update({ where: { userId, universityId, emailVerifiedAt: { not: null } }, data, select: projection }),
    countCompletedShares(userId, universityId),
  ]);
  return toProfileDTO(row, completedSharesCount);
}
