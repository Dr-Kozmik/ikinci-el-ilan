/**
 * Pure academic category, material type, file kind, and explore filter visibility module.
 * No server-only or DB imports — safe for client components, server services, and unit tests.
 */

export const LISTING_CATEGORIES = ['BOOK', 'NOTES', 'EQUIPMENT', 'DIGITAL', 'OTHER'] as const;
export type ListingCategoryValue = (typeof LISTING_CATEGORIES)[number];

export const LISTING_CATEGORY_SLUGS = [
  'kitaplar',
  'ders-notlari',
  'arac-gerecler',
  'dijital-kaynaklar',
  'diger',
] as const;
export type ListingCategorySlug = (typeof LISTING_CATEGORY_SLUGS)[number];

export const LISTING_MATERIAL_TYPES = ['PHYSICAL', 'DIGITAL'] as const;
export type ListingMaterialTypeValue = (typeof LISTING_MATERIAL_TYPES)[number];

export const LISTING_FILE_KINDS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT', 'IMAGE'] as const;
export type ListingFileKindValue = (typeof LISTING_FILE_KINDS)[number];

export type CategoryDefinition = {
  value: ListingCategoryValue;
  slug: ListingCategorySlug;
  label: string;
  shortLabel: string;
  allowsDigital: boolean;
  requiresDigital: boolean;
  searchAliases: readonly string[];
};

export const CATEGORY_DEFINITIONS: readonly CategoryDefinition[] = [
  {
    value: 'BOOK',
    slug: 'kitaplar',
    label: 'Kitaplar',
    shortLabel: 'Kitap',
    allowsDigital: false,
    requiresDigital: false,
    searchAliases: ['kitaplar', 'kitap', 'ders kitabi', 'ders kitabı', 'book'],
  },
  {
    value: 'NOTES',
    slug: 'ders-notlari',
    label: 'Ders notları',
    shortLabel: 'Ders notu',
    allowsDigital: true,
    requiresDigital: false,
    searchAliases: ['ders notlari', 'ders notları', 'ders notu', 'notlar', 'not', 'ozet', 'özet'],
  },
  {
    value: 'EQUIPMENT',
    slug: 'arac-gerecler',
    label: 'Araç gereçler',
    shortLabel: 'Araç gereç',
    allowsDigital: false,
    requiresDigital: false,
    searchAliases: [
      'arac gerecler',
      'araç gereçler',
      'arac gerec',
      'araç gereç',
      'ekipman',
      'cetvel',
      'pergel',
      'hesap makinesi',
      'laboratuvar',
    ],
  },
  {
    value: 'DIGITAL',
    slug: 'dijital-kaynaklar',
    label: 'Dijital kaynaklar',
    shortLabel: 'Dijital kaynak',
    allowsDigital: true,
    requiresDigital: true,
    searchAliases: ['dijital kaynaklar', 'dijital kaynak', 'dijital', 'pdf', 'slayt', 'dokuman', 'doküman', 'dosya'],
  },
  {
    value: 'OTHER',
    slug: 'diger',
    label: 'Diğer akademik materyaller',
    shortLabel: 'Diğer',
    allowsDigital: true,
    requiresDigital: false,
    searchAliases: ['diger', 'diğer', 'diger akademik materyaller', 'diğer akademik materyaller', 'akademik materyal'],
  },
] as const;

const DEFINITION_BY_CATEGORY = new Map<ListingCategoryValue, CategoryDefinition>(
  CATEGORY_DEFINITIONS.map((def) => [def.value, def]),
);

const CATEGORY_BY_SLUG = new Map<string, ListingCategoryValue>(
  CATEGORY_DEFINITIONS.map((def) => [def.slug, def.value]),
);

const CATEGORY_SET = new Set<string>(LISTING_CATEGORIES);

const MATERIAL_TYPE_LABELS: Record<ListingMaterialTypeValue, string> = {
  PHYSICAL: 'Fiziksel materyal',
  DIGITAL: 'Dijital kaynak',
};

const FILE_KIND_LABELS: Record<ListingFileKindValue, string> = {
  PDF: 'PDF',
  DOCX: 'Word (DOCX)',
  PPTX: 'Sunum (PPTX)',
  XLSX: 'Tablo (XLSX)',
  TXT: 'Metin (TXT)',
  IMAGE: 'Görsel',
};

export function categoryToSlug(category: ListingCategoryValue): ListingCategorySlug {
  return DEFINITION_BY_CATEGORY.get(category)!.slug;
}

export function slugToCategory(slug: string): ListingCategoryValue | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  return CATEGORY_BY_SLUG.get(normalized) ?? null;
}

export function parseCategoryParam(value: string | null | undefined): ListingCategoryValue | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const fromSlug = CATEGORY_BY_SLUG.get(trimmed.toLowerCase());
  if (fromSlug) return fromSlug;
  const upper = trimmed.toUpperCase();
  if (CATEGORY_SET.has(upper)) return upper as ListingCategoryValue;
  return null;
}

export function categoryLabel(category: ListingCategoryValue): string {
  return DEFINITION_BY_CATEGORY.get(category)!.label;
}

export function categoryShortLabel(category: ListingCategoryValue): string {
  return DEFINITION_BY_CATEGORY.get(category)!.shortLabel;
}

export function materialTypeLabel(materialType: ListingMaterialTypeValue): string {
  return MATERIAL_TYPE_LABELS[materialType];
}

export function fileKindLabel(kind: ListingFileKindValue): string {
  return FILE_KIND_LABELS[kind];
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

export function categoryRequiresDigital(category: ListingCategoryValue): boolean {
  return category === 'DIGITAL';
}

export function categoryAllowsDigital(category: ListingCategoryValue): boolean {
  return category === 'DIGITAL' || category === 'NOTES' || category === 'OTHER';
}

export function resolveMaterialType(
  category: ListingCategoryValue,
  requested?: ListingMaterialTypeValue | null,
): ListingMaterialTypeValue {
  if (category === 'DIGITAL') return 'DIGITAL';
  if (!categoryAllowsDigital(category)) return 'PHYSICAL';
  return requested === 'DIGITAL' ? 'DIGITAL' : 'PHYSICAL';
}

export type ExploreFilterVisibility = {
  effectiveMaterialType: ListingMaterialTypeValue | null;
  showMaterialType: boolean;
  showCondition: boolean;
  showFileKind: boolean;
};

export function getExploreFilterVisibility(input: {
  category?: ListingCategoryValue | null;
  materialType?: ListingMaterialTypeValue | null;
}): ExploreFilterVisibility {
  if (input.category === 'DIGITAL') {
    return {
      effectiveMaterialType: 'DIGITAL',
      showMaterialType: false,
      showCondition: false,
      showFileKind: true,
    };
  }
  if (input.category === 'BOOK' || input.category === 'EQUIPMENT') {
    return {
      effectiveMaterialType: 'PHYSICAL',
      showMaterialType: false,
      showCondition: true,
      showFileKind: false,
    };
  }
  const effectiveMaterialType = input.materialType ?? null;
  return {
    effectiveMaterialType,
    showMaterialType: true,
    showCondition: effectiveMaterialType === 'PHYSICAL',
    showFileKind: effectiveMaterialType === 'DIGITAL',
  };
}
