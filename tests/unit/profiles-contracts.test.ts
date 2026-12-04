import { describe, expect, it } from 'vitest';
import { profileInput, profilePatch } from '@/features/profiles/contracts';

describe('profileInput', () => {
  it('accepts and trims valid Turkish display names and optional/nullable departmentId', () => {
    expect(profileInput.parse({ displayName: '  Deniz Çağlar  ', departmentId: 'dept_mak' })).toEqual({
      displayName: 'Deniz Çağlar',
      departmentId: 'dept_mak',
    });
    expect(profileInput.parse({ displayName: 'Şükrü Ö. Kaya-2', departmentId: null })).toEqual({
      displayName: 'Şükrü Ö. Kaya-2',
      departmentId: null,
    });
    expect(profileInput.parse({ displayName: "İrem'in Notları" })).toEqual({
      displayName: "İrem'in Notları",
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
    expect(profilePatch.parse({ displayName: '  Yeni İsim  ' })).toEqual({ displayName: 'Yeni İsim' });
    expect(profilePatch.parse({ departmentId: 'dept_ceng' })).toEqual({ departmentId: 'dept_ceng' });
    expect(profilePatch.parse({ departmentId: null })).toEqual({ departmentId: null });
    expect(profilePatch.parse({ displayName: 'Ece Aydın', departmentId: 'dept_ee' })).toEqual({
      displayName: 'Ece Aydın',
      departmentId: 'dept_ee',
    });
  });

  it('rejects empty patch payloads and extra unknown properties', () => {
    expect(profilePatch.safeParse({}).success).toBe(false);
    expect(profilePatch.safeParse({ emailVerifiedAt: new Date().toISOString() }).success).toBe(false);
    expect(profilePatch.safeParse({ displayName: 'Ece Aydın', banned: false }).success).toBe(false);
  });
});
