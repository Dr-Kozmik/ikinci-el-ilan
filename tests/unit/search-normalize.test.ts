import { describe, expect, it } from 'vitest';
import {
  compactSearch,
  courseSearchKey,
  expandSearchQuery,
  matchesSearchText,
  normalizeSearch,
} from '@/features/search/normalize';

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

  it('supports trailing roman numerals i, v, and x as well as compact termo2', () => {
    expect(courseSearchKey('termo2')).toBe('termodinamik2');
    expect(courseSearchKey('termo 1')).toBe('termodinamik1');
    expect(courseSearchKey('Termodinamik I')).toBe('termodinamik1');
    expect(courseSearchKey('Fizik I')).toBe('fizik1');
    expect(courseSearchKey('Tarih V')).toBe('tarih5');
  });
});

describe('expandSearchQuery and matchesSearchText', () => {
  it('expands "termo 2" to match listings titled "Termodinamik II" even without a course link', () => {
    const terms = expandSearchQuery('termo 2');
    expect(terms).toContain('termo2');
    expect(terms).toContain('termoii');
    expect(terms).toContain('termodinamik2');
    expect(terms).toContain('termodinamikii');

    expect(matchesSearchText('Termodinamik II', 'termo 2')).toBe(true);
    expect(matchesSearchText('Termodinamik II — Çengel 8. Baskı', 'termo 2')).toBe(true);
    expect(matchesSearchText('TERMODİNAMİK II Ders Kitabı', 'TERMO 2')).toBe(true);
    expect(matchesSearchText('Termodinamik II', 'termo2')).toBe(true);
    expect(matchesSearchText('Termodinamik 2', 'termo ii')).toBe(true);
    expect(matchesSearchText('Termodinamik I', 'termo 2')).toBe(false);
    expect(matchesSearchText('Lineer Cebir', 'termo 2')).toBe(false);
  });

  it('expands Roman numerals and course abbreviations bidirectionally', () => {
    expect(matchesSearchText('Fizik 2 Ders Notu', 'Fizik II')).toBe(true);
    expect(matchesSearchText('Fizik II Ders Kitabı', 'fiz 2')).toBe(true);
    expect(matchesSearchText('Matematik III', 'mat 3')).toBe(true);
    expect(matchesSearchText('Termodinamik II — Çengel', 'termo 2 cengel')).toBe(true);
    expect(expandSearchQuery('   ')).toEqual([]);
  });
});
