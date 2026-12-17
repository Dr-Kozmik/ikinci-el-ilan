import { z } from 'zod';
import { AVATARS, maskDisplayName } from './identity';

export const STUDENT_STATUSES = ['STUDENT', 'GRADUATE'] as const;
export type StudentStatusValue = (typeof STUDENT_STATUSES)[number];

export const CLASS_YEARS = [1, 2, 3, 4, 5, 6] as const;
export type ClassYearValue = (typeof CLASS_YEARS)[number];

export function classYearLabel(year: number): string {
  if (year === 5) return '5. sınıf / Yüksek lisans';
  if (year === 6) return '6. sınıf / Doktora';
  return `${year}. sınıf`;
}

export function studentStatusLabel(
  status: StudentStatusValue | null | undefined,
  classYear?: number | null,
): string | null {
  if (status === 'GRADUATE') return 'Mezun';
  if (status === 'STUDENT') {
    if (typeof classYear === 'number' && classYear >= 1 && classYear <= 6) {
      return `Öğrenci · ${classYearLabel(classYear)}`;
    }
    return 'Öğrenci';
  }
  return null;
}

const bioField = z
  .string()
  .trim()
  .max(280, 'Biyografi en fazla 280 karakter olabilir.')
  .refine((v) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v), 'Geçersiz karakter içeriyor.')
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

function normalizeStudentFields<T extends { studentStatus?: StudentStatusValue | null; classYear?: number | null }>(
  data: T,
): T {
  if (data.studentStatus === 'GRADUATE' || data.studentStatus === null) {
    return { ...data, classYear: null };
  }
  return data;
}

const profileBase = z.strictObject({
  displayName: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\p{N} .’'*-]+$/u).transform(maskDisplayName),
  departmentId: z.string().min(1).max(128).nullable().optional(),
  avatar: z.enum(AVATARS).optional(),
  studentStatus: z.enum(STUDENT_STATUSES).nullable().optional(),
  classYear: z.number().int().min(1).max(6).nullable().optional(),
  bio: bioField,
});

/** The real name is only used to build the masked form ("M**** O****"); it is never stored. */
export const profileInput = profileBase.transform(normalizeStudentFields);
export const profilePatch = profileBase
  .partial()
  .refine((data) => Object.keys(data).length > 0)
  .transform(normalizeStudentFields);
