import { describe, expect, it } from 'vitest';
import { compactSearch, courseSearchKey, normalizeSearch } from '@/features/search/normalize';

describe('normalizeSearch', () => {
  it('folds Turkish diacritics, dotless i, uppercase, and punctuation into spaces', () => {
    expect(normalizeSearch('Termodinamik — Çengel')).toBe('termodinamik cengel');
    expect(normalizeSearch('İSTATİSTİK ve Olasılık')).toBe('istatistik ve olasilik');
    expect(normalizeSearch('Şehir, Işık, Öğrenci, Ücret, Ğ')).toBe('sehir isik ogrenci ucret g');
    expect(normalizeSearch('  Makine-Müh.   101!!  ')).toBe('makine muh 101');
  });

  it('returns empty string for blank or punctuation-only input', () => {
    expect(normalizeSearch('   ')).toBe('');
    expect(normalizeSearch('--- / ***')).toBe('');
  });
});

describe('compactSearch', () => {
  it('removes spaces after Turkish normalization', () => {
    expect(compactSearch('Termodinamik II')).toBe('termodinamikii');
    expect(compactSearch('termo 2')).toBe('termo2');
    expect(compactSearch('MAK 204')).toBe('mak204');
  });
});

describe('courseSearchKey', () => {
  it('matches "termo 2" with "Termodinamik II"', () => {
    expect(courseSearchKey('termo 2')).toBe('termodinamik2');
    expect(courseSearchKey('Termodinamik II')).toBe('termodinamik2');
    expect(courseSearchKey('termo 2')).toBe(courseSearchKey('Termodinamik II'));
  });

  it('normalizes spacing, casing, and hyphenation variants of termo 2', () => {
    const target = courseSearchKey('Termodinamik II');
    expect(courseSearchKey('TERMO 2')).toBe(target);
    expect(courseSearchKey('  Termo   2  ')).toBe(target);
    expect(courseSearchKey('termo-2')).toBe(target);
    expect(courseSearchKey('termo ii')).toBe(target);
    expect(courseSearchKey('TERMODİNAMİK II')).toBe(target);
  });

  it('converts supported roman numeral tokens ii through ix', () => {
    expect(courseSearchKey('Fizik II')).toBe('fizik2');
    expect(courseSearchKey('Matematik III')).toBe('matematik3');
    expect(courseSearchKey('Kimya IV')).toBe('kimya4');
    expect(courseSearchKey('Tarih VI')).toBe('tarih6');
    expect(courseSearchKey('Tasarım IX')).toBe('tasarim9');
  });

  it('does not rewrite termo when not followed purely by digits', () => {
    expect(courseSearchKey('termo')).toBe('termo');
    expect(courseSearchKey('termodinamik ders notu')).toBe('termodinamikdersnotu');
  });
});
