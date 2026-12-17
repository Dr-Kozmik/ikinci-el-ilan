import { describe, expect, it } from 'vitest';
import {
  classYearLabel,
  profileInput,
  profilePatch,
  studentStatusLabel,
} from '@/features/profiles/contracts';
import { avatarInfo, maskDisplayName } from '@/features/profiles/identity';

describe('profileInput', () => {
  it('accepts and trims valid Turkish display names and optional/nullable departmentId', () => {
    expect(profileInput.parse({ displayName: '  Deniz Çağlar  ', departmentId: 'dept_mak' })).toEqual({
      displayName: 'D**** Ç****',
      departmentId: 'dept_mak',
    });
    expect(profileInput.parse({ displayName: 'Şükrü Ö. Kaya-2', departmentId: null })).toEqual({
      displayName: 'Ş**** Ö**** K****',
      departmentId: null,
    });
    expect(profileInput.parse({ displayName: "İrem'in Notları" })).toEqual({
      displayName: 'İ**** N****',
    });
  });

  it('rejects too-short, too-long, or unsafe display names', () => {
    expect(profileInput.safeParse({ displayName: '' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: '   ' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: ' A ' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'a'.repeat(61) }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: '<script>alert(1)</script>' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'user@ogr.akdeniz.edu.tr' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz\nKaya' }).success).toBe(false);
  });

  it('rejects empty/overlong departmentId and unknown fields', () => {
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', departmentId: '' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', departmentId: 'd'.repeat(129) }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', email: 'x@ogr.akdeniz.edu.tr' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', role: 'MODERATOR' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', universityId: 'other' }).success).toBe(false);
  });
});

describe('profilePatch', () => {
  it('accepts partial updates with at least one allowed field', () => {
    expect(profilePatch.parse({ displayName: '  Yeni İsim  ' })).toEqual({ displayName: 'Y**** İ****' });
    expect(profilePatch.parse({ departmentId: 'dept_ceng' })).toEqual({ departmentId: 'dept_ceng' });
    expect(profilePatch.parse({ departmentId: null })).toEqual({ departmentId: null });
    expect(profilePatch.parse({ displayName: 'Ece Aydın', departmentId: 'dept_ee' })).toEqual({
      displayName: 'E**** A****',
      departmentId: 'dept_ee',
    });
  });

  it('rejects empty patch payloads and extra unknown properties', () => {
    expect(profilePatch.safeParse({}).success).toBe(false);
    expect(profilePatch.safeParse({ emailVerifiedAt: new Date().toISOString() }).success).toBe(false);
    expect(profilePatch.safeParse({ displayName: 'Ece Aydın', banned: false }).success).toBe(false);
  });
});

describe('Kampüs360 identity (ADR-013)', () => {
  it('masks every word to its first letter plus four stars, so the name length does not leak', () => {
    expect(maskDisplayName('mehmet oruç')).toBe('M**** O****');
    expect(maskDisplayName('  ilker   Ünal ')).toBe('İ**** Ü****');
    expect(maskDisplayName('Ab')).toBe('A****');
    expect(maskDisplayName('M**** O****')).toBe('M**** O****');
  });

  it('accepts an animal avatar and rejects anything else', () => {
    expect(profileInput.parse({ displayName: 'Deniz Kaya', avatar: 'PENGUIN' })).toEqual({ displayName: 'D**** K****', avatar: 'PENGUIN' });
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', avatar: 'PHOTO' }).success).toBe(false);
    expect(profileInput.safeParse({ displayName: 'Deniz Kaya', image: 'https://x.test/me.jpg' }).success).toBe(false);
    expect(avatarInfo('UNKNOWN')).toEqual(avatarInfo('CAT'));
  });
});

describe('student status, class year, and bio fields (§9)', () => {
  it('accepts valid studentStatus, classYear, and bio values', () => {
    expect(
      profileInput.parse({
        displayName: 'Deniz Kaya',
        studentStatus: 'STUDENT',
        classYear: 3,
        bio: '  Termodinamik ve robotik üzerine çalışıyorum.  ',
      }),
    ).toEqual({
      displayName: 'D**** K****',
      studentStatus: 'STUDENT',
      classYear: 3,
      bio: 'Termodinamik ve robotik üzerine çalışıyorum.',
    });

    expect(profilePatch.parse({ bio: '   ' })).toEqual({ bio: null });
    expect(profilePatch.parse({ bio: '' })).toEqual({ bio: null });
    expect(profilePatch.parse({ bio: 'a'.repeat(280) })).toEqual({ bio: 'a'.repeat(280) });
  });

  it('clears classYear whenever studentStatus is GRADUATE or null', () => {
    expect(
      profileInput.parse({
        displayName: 'Deniz Kaya',
        studentStatus: 'GRADUATE',
        classYear: 4,
      }),
    ).toEqual({
      displayName: 'D**** K****',
      studentStatus: 'GRADUATE',
      classYear: null,
    });

    expect(profilePatch.parse({ studentStatus: 'GRADUATE' })).toEqual({
      studentStatus: 'GRADUATE',
      classYear: null,
    });

    expect(profilePatch.parse({ studentStatus: null })).toEqual({
      studentStatus: null,
      classYear: null,
    });
  });

  it('rejects out-of-range classYear, invalid studentStatus, overlong or control-char bio', () => {
    expect(profilePatch.safeParse({ studentStatus: 'ALUMNI' }).success).toBe(false);
    expect(profilePatch.safeParse({ classYear: 0 }).success).toBe(false);
    expect(profilePatch.safeParse({ classYear: 7 }).success).toBe(false);
    expect(profilePatch.safeParse({ classYear: 2.5 }).success).toBe(false);
    expect(profilePatch.safeParse({ bio: 'a'.repeat(281) }).success).toBe(false);
    expect(profilePatch.safeParse({ bio: 'Merhaba\x00Dünya' }).success).toBe(false);
  });

  it('formats Turkish labels for student status and class year', () => {
    expect(classYearLabel(1)).toBe('1. sınıf');
    expect(classYearLabel(5)).toBe('5. sınıf / Yüksek lisans');
    expect(classYearLabel(6)).toBe('6. sınıf / Doktora');
    expect(studentStatusLabel('GRADUATE', 4)).toBe('Mezun');
    expect(studentStatusLabel('STUDENT', 3)).toBe('Öğrenci · 3. sınıf');
    expect(studentStatusLabel('STUDENT', 5)).toBe('Öğrenci · 5. sınıf / Yüksek lisans');
    expect(studentStatusLabel('STUDENT', 6)).toBe('Öğrenci · 6. sınıf / Doktora');
    expect(studentStatusLabel('STUDENT', null)).toBe('Öğrenci');
    expect(studentStatusLabel(null, 2)).toBeNull();
  });
});

describe('Turkish field-specific Zod validation messages', () => {
  it('returns clear Turkish field messages for displayName rules', () => {
    const tooShort = profileInput.safeParse({ displayName: 'A' });
    expect(tooShort.success).toBe(false);
    if (!tooShort.success) {
      expect(tooShort.error.flatten().fieldErrors.displayName).toContain('Ad soyad en az 2 karakter olmalı.');
    }

    const tooLong = profileInput.safeParse({ displayName: 'a'.repeat(61) });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.flatten().fieldErrors.displayName).toContain('Ad soyad en fazla 60 karakter olabilir.');
    }

    const badChars = profileInput.safeParse({ displayName: 'Deniz@Kaya' });
    expect(badChars.success).toBe(false);
    if (!badChars.success) {
      expect(badChars.error.flatten().fieldErrors.displayName).toContain(
        'Ad soyad yalnızca harf, rakam ve temel noktalama içerebilir.',
      );
    }

    const wrongType = profileInput.safeParse({ displayName: 123 });
    expect(wrongType.success).toBe(false);
    if (!wrongType.success) {
      expect(wrongType.error.flatten().fieldErrors.displayName).toContain('Ad soyad en az 2 karakter olmalı.');
    }
  });

  it('returns clear Turkish field messages for departmentId, avatar, studentStatus, classYear, and bio', () => {
    const emptyDept = profileInput.safeParse({ displayName: 'Deniz Kaya', departmentId: '' });
    expect(emptyDept.success).toBe(false);
    if (!emptyDept.success) {
      expect(emptyDept.error.flatten().fieldErrors.departmentId).toContain('Geçerli bir bölüm seç.');
    }

    const longDept = profileInput.safeParse({ displayName: 'Deniz Kaya', departmentId: 'd'.repeat(129) });
    expect(longDept.success).toBe(false);
    if (!longDept.success) {
      expect(longDept.error.flatten().fieldErrors.departmentId).toContain('Geçerli bir bölüm seç.');
    }

    const badAvatar = profileInput.safeParse({ displayName: 'Deniz Kaya', avatar: 'PHOTO' });
    expect(badAvatar.success).toBe(false);
    if (!badAvatar.success) {
      expect(badAvatar.error.flatten().fieldErrors.avatar).toContain('Geçerli bir avatar seç.');
    }

    const badStatus = profilePatch.safeParse({ studentStatus: 'ALUMNI' });
    expect(badStatus.success).toBe(false);
    if (!badStatus.success) {
      expect(badStatus.error.flatten().fieldErrors.studentStatus).toContain(
        'Geçerli bir öğrenci veya mezun durumu seç.',
      );
    }

    for (const invalidYear of [0, 7, 2.5, '3']) {
      const badYear = profilePatch.safeParse({ classYear: invalidYear });
      expect(badYear.success).toBe(false);
      if (!badYear.success) {
        expect(badYear.error.flatten().fieldErrors.classYear).toContain('Sınıf 1 ile 6 arasında olmalı.');
      }
    }

    const longBio = profilePatch.safeParse({ bio: 'a'.repeat(281) });
    expect(longBio.success).toBe(false);
    if (!longBio.success) {
      expect(longBio.error.flatten().fieldErrors.bio).toContain('Biyografi en fazla 280 karakter olabilir.');
    }

    const controlBio = profilePatch.safeParse({ bio: 'Merhaba\x00Dünya' });
    expect(controlBio.success).toBe(false);
    if (!controlBio.success) {
      expect(controlBio.error.flatten().fieldErrors.bio).toContain('Biyografi geçersiz karakter içeriyor.');
    }

    const wrongBioType = profilePatch.safeParse({ bio: 42 });
    expect(wrongBioType.success).toBe(false);
    if (!wrongBioType.success) {
      expect(wrongBioType.error.flatten().fieldErrors.bio).toContain('Biyografi metin olmalı.');
    }
  });

  it('returns clear Turkish message for empty profilePatch', () => {
    const emptyPatch = profilePatch.safeParse({});
    expect(emptyPatch.success).toBe(false);
    if (!emptyPatch.success) {
      expect(emptyPatch.error.flatten().formErrors).toContain('Güncellenecek en az bir alan gönder.');
    }
  });
});
