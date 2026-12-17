import { describe, expect, it } from 'vitest';
import {
  LISTING_CATEGORIES,
  LISTING_FILE_KINDS,
  LISTING_MATERIAL_TYPES,
  categoryAllowsDigital,
  categoryLabel,
  categoryRequiresDigital,
  categoryShortLabel,
  categoryToSlug,
  fileKindLabel,
  formatFileSize,
  getExploreFilterVisibility,
  materialTypeLabel,
  parseCategoryParam,
  resolveMaterialType,
  slugToCategory,
  type ListingCategorySlug,
  type ListingCategoryValue,
} from '@/features/listings/categories';
import { isSignificantListingEdit } from '@/features/moderation/significance';
import { buildListingSnapshot, parseListingSnapshot } from '@/features/moderation/snapshots';

describe('academic categories & slugs', () => {
  const expectedSlugs: Record<ListingCategoryValue, ListingCategorySlug> = {
    BOOK: 'kitaplar',
    NOTES: 'ders-notlari',
    EQUIPMENT: 'arac-gerecler',
    DIGITAL: 'dijital-kaynaklar',
    OTHER: 'diger',
  };

  it('round-trips categoryToSlug and slugToCategory for all 5 categories', () => {
    expect(LISTING_CATEGORIES).toEqual(['BOOK', 'NOTES', 'EQUIPMENT', 'DIGITAL', 'OTHER']);

    for (const category of LISTING_CATEGORIES) {
      const slug = categoryToSlug(category);
      expect(slug).toBe(expectedSlugs[category]);
      expect(slugToCategory(slug)).toBe(category);
    }
  });

  it('normalizes whitespace/case and rejects empty or unknown slugs in slugToCategory', () => {
    expect(slugToCategory('  KITAPLAR  ')).toBe('BOOK');
    expect(slugToCategory('\tDers-Notlari\n')).toBe('NOTES');
    expect(slugToCategory('ARAC-GERECLER')).toBe('EQUIPMENT');
    expect(slugToCategory('  dijital-kaynaklar ')).toBe('DIGITAL');
    expect(slugToCategory('DIGER')).toBe('OTHER');

    expect(slugToCategory('')).toBeNull();
    expect(slugToCategory('   ')).toBeNull();
    expect(slugToCategory('bilinmeyen')).toBeNull();
    expect(slugToCategory('BOOK')).toBeNull();
  });

  it('parses slugs and case-insensitive enum values in parseCategoryParam', () => {
    for (const category of LISTING_CATEGORIES) {
      expect(parseCategoryParam(expectedSlugs[category])).toBe(category);
      expect(parseCategoryParam(` ${expectedSlugs[category].toUpperCase()} `)).toBe(category);
      expect(parseCategoryParam(category)).toBe(category);
      expect(parseCategoryParam(`  ${category.toLowerCase()}  `)).toBe(category);
    }

    expect(parseCategoryParam(null)).toBeNull();
    expect(parseCategoryParam(undefined)).toBeNull();
    expect(parseCategoryParam('')).toBeNull();
    expect(parseCategoryParam('   ')).toBeNull();
    expect(parseCategoryParam('electronics')).toBeNull();
    expect(parseCategoryParam('ders_notlari')).toBeNull();
  });
});

describe('material type rules by category', () => {
  it('identifies categoryRequiresDigital and categoryAllowsDigital accurately', () => {
    expect(categoryRequiresDigital('BOOK')).toBe(false);
    expect(categoryRequiresDigital('NOTES')).toBe(false);
    expect(categoryRequiresDigital('EQUIPMENT')).toBe(false);
    expect(categoryRequiresDigital('DIGITAL')).toBe(true);
    expect(categoryRequiresDigital('OTHER')).toBe(false);

    expect(categoryAllowsDigital('BOOK')).toBe(false);
    expect(categoryAllowsDigital('NOTES')).toBe(true);
    expect(categoryAllowsDigital('EQUIPMENT')).toBe(false);
    expect(categoryAllowsDigital('DIGITAL')).toBe(true);
    expect(categoryAllowsDigital('OTHER')).toBe(true);
  });

  it('resolves effective materialType for every category and requested value', () => {
    const requestedOptions = ['PHYSICAL', 'DIGITAL', null, undefined] as const;

    for (const requested of requestedOptions) {
      expect(resolveMaterialType('BOOK', requested)).toBe('PHYSICAL');
      expect(resolveMaterialType('EQUIPMENT', requested)).toBe('PHYSICAL');
      expect(resolveMaterialType('DIGITAL', requested)).toBe('DIGITAL');
    }

    for (const hybridCategory of ['NOTES', 'OTHER'] as const) {
      expect(resolveMaterialType(hybridCategory, 'DIGITAL')).toBe('DIGITAL');
      expect(resolveMaterialType(hybridCategory, 'PHYSICAL')).toBe('PHYSICAL');
      expect(resolveMaterialType(hybridCategory, null)).toBe('PHYSICAL');
      expect(resolveMaterialType(hybridCategory, undefined)).toBe('PHYSICAL');
    }
  });
});

describe('getExploreFilterVisibility', () => {
  it('locks DIGITAL category to digital files only', () => {
    for (const materialType of [undefined, null, 'PHYSICAL', 'DIGITAL'] as const) {
      expect(getExploreFilterVisibility({ category: 'DIGITAL', materialType })).toEqual({
        effectiveMaterialType: 'DIGITAL',
        showMaterialType: false,
        showCondition: false,
        showFileKind: true,
      });
    }
  });

  it('locks BOOK and EQUIPMENT categories to physical condition filters', () => {
    for (const category of ['BOOK', 'EQUIPMENT'] as const) {
      for (const materialType of [undefined, null, 'PHYSICAL', 'DIGITAL'] as const) {
        expect(getExploreFilterVisibility({ category, materialType })).toEqual({
          effectiveMaterialType: 'PHYSICAL',
          showMaterialType: false,
          showCondition: true,
          showFileKind: false,
        });
      }
    }
  });

  it('reveals conditional filters for hybrid or unset categories based on materialType', () => {
    for (const category of ['NOTES', 'OTHER', null, undefined] as const) {
      expect(getExploreFilterVisibility({ category, materialType: null })).toEqual({
        effectiveMaterialType: null,
        showMaterialType: true,
        showCondition: false,
        showFileKind: false,
      });
      expect(getExploreFilterVisibility({ category, materialType: undefined })).toEqual({
        effectiveMaterialType: null,
        showMaterialType: true,
        showCondition: false,
        showFileKind: false,
      });
      expect(getExploreFilterVisibility({ category, materialType: 'PHYSICAL' })).toEqual({
        effectiveMaterialType: 'PHYSICAL',
        showMaterialType: true,
        showCondition: true,
        showFileKind: false,
      });
      expect(getExploreFilterVisibility({ category, materialType: 'DIGITAL' })).toEqual({
        effectiveMaterialType: 'DIGITAL',
        showMaterialType: true,
        showCondition: false,
        showFileKind: true,
      });
    }
  });
});

describe('labels and formatFileSize', () => {
  it('returns Turkish labels for categories, material types, and file kinds', () => {
    expect(categoryLabel('BOOK')).toBe('Kitaplar');
    expect(categoryLabel('NOTES')).toBe('Ders notları');
    expect(categoryLabel('EQUIPMENT')).toBe('Araç gereçler');
    expect(categoryLabel('DIGITAL')).toBe('Dijital kaynaklar');
    expect(categoryLabel('OTHER')).toBe('Diğer akademik materyaller');

    expect(categoryShortLabel('BOOK')).toBe('Kitap');
    expect(categoryShortLabel('NOTES')).toBe('Ders notu');
    expect(categoryShortLabel('EQUIPMENT')).toBe('Araç gereç');
    expect(categoryShortLabel('DIGITAL')).toBe('Dijital kaynak');
    expect(categoryShortLabel('OTHER')).toBe('Diğer');

    expect(LISTING_MATERIAL_TYPES).toEqual(['PHYSICAL', 'DIGITAL']);
    expect(materialTypeLabel('PHYSICAL')).toBe('Fiziksel materyal');
    expect(materialTypeLabel('DIGITAL')).toBe('Dijital kaynak');

    expect(LISTING_FILE_KINDS).toEqual(['PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT', 'IMAGE']);
    expect(fileKindLabel('PDF')).toBe('PDF');
    expect(fileKindLabel('DOCX')).toBe('Word (DOCX)');
    expect(fileKindLabel('PPTX')).toBe('Sunum (PPTX)');
    expect(fileKindLabel('XLSX')).toBe('Tablo (XLSX)');
    expect(fileKindLabel('TXT')).toBe('Metin (TXT)');
    expect(fileKindLabel('IMAGE')).toBe('Görsel');
  });

  it('formats byte counts into human-readable units', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(-128)).toBe('0 B');
    expect(formatFileSize(Number.NaN)).toBe('0 B');
    expect(formatFileSize(Number.POSITIVE_INFINITY)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatFileSize(1024 * 1024 * 1024)).toBe('1.0 GB');
  });
});

describe('moderation significance & snapshots for academic listings', () => {
  const baseFields = {
    title: 'Termodinamik II Ders Notları',
    description: 'Vize ve final özetleri',
    category: 'NOTES' as const,
    materialType: 'PHYSICAL' as const,
    condition: 'GOOD' as const,
    courseId: 'course_mak204',
  };

  it('detects materialType and nullable condition changes in isSignificantListingEdit', () => {
    expect(isSignificantListingEdit(baseFields, { ...baseFields })).toBe(false);

    // Omitted materialType defaults to PHYSICAL
    const withoutMaterialType = {
      title: baseFields.title,
      description: baseFields.description,
      category: baseFields.category,
      condition: baseFields.condition,
      courseId: baseFields.courseId,
    };
    expect(isSignificantListingEdit(withoutMaterialType, baseFields)).toBe(false);
    expect(
      isSignificantListingEdit(withoutMaterialType, { ...baseFields, materialType: 'DIGITAL' }),
    ).toBe(true);

    // Switching PHYSICAL <-> DIGITAL is significant
    expect(
      isSignificantListingEdit(baseFields, { ...baseFields, materialType: 'DIGITAL' }),
    ).toBe(true);

    // Nullable condition changes are significant
    expect(isSignificantListingEdit(baseFields, { ...baseFields, condition: null })).toBe(true);
    expect(
      isSignificantListingEdit(
        { ...baseFields, materialType: 'DIGITAL', condition: null },
        { ...baseFields, materialType: 'DIGITAL', condition: 'LIKE_NEW' },
      ),
    ).toBe(true);
    expect(
      isSignificantListingEdit(
        { ...baseFields, materialType: 'DIGITAL', condition: null },
        { ...baseFields, materialType: 'DIGITAL', condition: null },
      ),
    ).toBe(false);
  });

  it('builds and parses snapshots with materialType, null condition, and file IDs', () => {
    const snapshot = buildListingSnapshot(
      {
        title: 'Algoritmalar PDF Paketi',
        description: 'Tüm hafta slaytları ve örnek sorular.',
        category: 'DIGITAL',
        materialType: 'DIGITAL',
        condition: null,
        courseId: 'course_bil202',
        priceMode: 'FREE',
      },
      {
        imageIds: [],
        fileIds: ['file_1', 'file_2'],
        proposedFileIds: ['file_3'],
        deletedFileIds: ['file_1'],
      },
    );

    expect(snapshot).toEqual({
      title: 'Algoritmalar PDF Paketi',
      description: 'Tüm hafta slaytları ve örnek sorular.',
      category: 'DIGITAL',
      materialType: 'DIGITAL',
      condition: null,
      courseId: 'course_bil202',
      priceMode: 'FREE',
      imageIds: [],
      fileIds: ['file_1', 'file_2'],
      proposedFileIds: ['file_3'],
      deletedFileIds: ['file_1'],
    });

    expect(parseListingSnapshot(snapshot)).toEqual(snapshot);
  });

  it('defaults materialType to PHYSICAL and fileIds to [] for legacy snapshots', () => {
    const legacySnapshot = {
      title: 'Fizik I Kitabı',
      description: 'Temiz kullanılmış.',
      category: 'BOOK',
      condition: 'LIKE_NEW',
      courseId: null,
      priceMode: 'SWAP',
      imageIds: ['img_1'],
    };

    const parsed = parseListingSnapshot(legacySnapshot);
    expect(parsed).toEqual({
      ...legacySnapshot,
      materialType: 'PHYSICAL',
      fileIds: [],
    });

    const builtDefault = buildListingSnapshot(
      {
        title: 'Fizik I Kitabı',
        description: 'Temiz kullanılmış.',
        category: 'BOOK',
        condition: 'LIKE_NEW',
        courseId: null,
        priceMode: 'FREE',
      },
      { imageIds: ['img_1'] },
    );
    expect(builtDefault.materialType).toBe('PHYSICAL');
    expect(builtDefault.fileIds).toEqual([]);

    expect(parseListingSnapshot({ invalid: true })).toBeNull();
  });
});
