'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, BookOpen, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { Button, ButtonLink, Input, PageContainer } from '@/components/ui';
import { ListingGrid, type ListingCardDTO, type ListingCondition } from '@/components/listing-card';
import { GuestLoginCta } from '@/components/guest-cta';
import {
  CATEGORY_DEFINITIONS,
  LISTING_FILE_KINDS,
  LISTING_MATERIAL_TYPES,
  categoryLabel,
  categoryToSlug,
  fileKindLabel,
  getExploreFilterVisibility,
  materialTypeLabel,
  parseCategoryParam,
  type ListingCategoryValue,
  type ListingFileKindValue,
  type ListingMaterialTypeValue,
} from '@/features/listings/categories';
import type {
  FavoriteItemDTO,
  ListingMetadataDTO,
  UnavailableFavoriteDTO,
} from '@/features/listings/contracts';
import { request } from './api';
import { ResourceError, useResource } from './resource';

export type ViewerKind = 'member' | 'guest';

type Results = {
  items: (ListingCardDTO | UnavailableFavoriteDTO)[];
  nextCursor: string | null;
  totalCount?: number;
};

const VALID_CONDITIONS = new Set<string>(['LIKE_NEW', 'GOOD', 'FAIR']);
const VALID_MATERIAL_TYPES = new Set<string>(LISTING_MATERIAL_TYPES);
const VALID_FILE_KINDS = new Set<string>(LISTING_FILE_KINDS);

const CONDITION_LABELS: Record<ListingCondition, string> = {
  LIKE_NEW: 'Yeni gibi',
  GOOD: 'İyi',
  FAIR: 'Kullanılmış',
};

function isUnavailableFavorite(item: ListingCardDTO | UnavailableFavoriteDTO): item is UnavailableFavoriteDTO {
  return 'unavailable' in item && item.unavailable === true;
}

function parseMaterialType(value: string | null): ListingMaterialTypeValue | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return VALID_MATERIAL_TYPES.has(upper) ? (upper as ListingMaterialTypeValue) : null;
}

function parseCondition(value: string | null): ListingCondition | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return VALID_CONDITIONS.has(upper) ? (upper as ListingCondition) : null;
}

function parseFileKind(value: string | null): ListingFileKindValue | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return VALID_FILE_KINDS.has(upper) ? (upper as ListingFileKindValue) : null;
}

function buildExploreHref(filters: {
  q?: string;
  category?: ListingCategoryValue | null;
  department?: string;
  course?: string;
  materialType?: ListingMaterialTypeValue | null;
  condition?: ListingCondition | null;
  fileKind?: ListingFileKindValue | null;
}): string {
  const qs = new URLSearchParams();
  const trimmedQ = filters.q?.trim();
  if (trimmedQ) qs.set('q', trimmedQ);
  if (filters.category) qs.set('kategori', categoryToSlug(filters.category));
  if (filters.department) qs.set('department', filters.department);
  if (filters.course) qs.set('course', filters.course);

  const visibility = getExploreFilterVisibility({
    category: filters.category ?? null,
    materialType: filters.materialType ?? null,
  });
  if (visibility.showMaterialType && filters.materialType) {
    qs.set('materialType', filters.materialType);
  }
  if (visibility.showCondition && filters.condition) {
    qs.set('condition', filters.condition);
  }
  if (visibility.showFileKind && filters.fileKind) {
    qs.set('fileKind', filters.fileKind);
  }

  const serialized = qs.toString();
  return serialized ? `/kesfet?${serialized}` : '/kesfet';
}

export function Marketplace({
  favorites = false,
  own = false,
  viewerKind = 'member',
}: {
  favorites?: boolean;
  own?: boolean;
  viewerKind?: ViewerKind;
}) {
  const guest = viewerKind === 'guest';
  const params = useSearchParams();
  const paramsKey = params.toString();
  const router = useRouter();

  const urlQ = (params.get('q') ?? '').trim();
  const urlCategory = parseCategoryParam(params.get('kategori') ?? params.get('category'));
  const urlDepartment = (params.get('department') ?? '').trim();
  const urlCourse = (params.get('course') ?? '').trim();
  const rawMaterialType = parseMaterialType(params.get('materialType'));
  const rawCondition = parseCondition(params.get('condition'));
  const rawFileKind = parseFileKind(params.get('fileKind'));

  const urlVisibility = getExploreFilterVisibility({
    category: urlCategory,
    materialType: rawMaterialType,
  });

  const activeMaterialType = urlVisibility.showMaterialType ? rawMaterialType : null;
  const activeCondition = urlVisibility.showCondition ? rawCondition : null;
  const activeFileKind = urlVisibility.showFileKind ? rawFileKind : null;

  const [showFilters, setShowFilters] = useState(false);
  const [notice, setNotice] = useState('');
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);

  type FilterDraft = {
    key: string;
    q: string;
    category: ListingCategoryValue | null;
    department: string;
    course: string;
    materialType: ListingMaterialTypeValue | null;
    condition: ListingCondition | null;
    fileKind: ListingFileKindValue | null;
  };

  const urlDraft: FilterDraft = {
    key: paramsKey,
    q: urlQ,
    category: urlCategory,
    department: urlDepartment,
    course: urlCourse,
    materialType: activeMaterialType,
    condition: activeCondition,
    fileKind: activeFileKind,
  };

  const [draftOverride, setDraftOverride] = useState<FilterDraft | null>(null);
  const draft = draftOverride && draftOverride.key === paramsKey ? draftOverride : urlDraft;

  function patchDraft(patch: Partial<Omit<FilterDraft, 'key'>>) {
    setDraftOverride((prev) => {
      const current = prev && prev.key === paramsKey ? prev : urlDraft;
      return { ...current, ...patch, key: paramsKey };
    });
  }

  const formVisibility = getExploreFilterVisibility({
    category: draft.category,
    materialType: draft.materialType,
  });

  const base = favorites ? '/api/favorites' : own ? '/api/me/listings' : '/api/listings';

  const apiQueryString = (() => {
    if (favorites || own) {
      return paramsKey;
    }
    const qs = new URLSearchParams();
    if (urlQ) qs.set('q', urlQ);
    if (urlCategory) qs.set('category', categoryToSlug(urlCategory));
    if (urlDepartment) qs.set('department', urlDepartment);
    if (urlCourse) qs.set('course', urlCourse);
    if (activeMaterialType) qs.set('materialType', activeMaterialType);
    if (activeCondition) qs.set('condition', activeCondition);
    if (activeFileKind) qs.set('fileKind', activeFileKind);
    return qs.toString();
  })();

  const requestUrl = apiQueryString ? `${base}?${apiQueryString}` : base;
  const { data, error, loading, refresh } = useResource<Results>(requestUrl);
  const { data: meta } = useResource<ListingMetadataDTO>('/api/metadata');

  const [pagination, setPagination] = useState<{
    source: Results | null;
    extra: (ListingCardDTO | UnavailableFavoriteDTO)[];
    cursor: string | null;
  }>({ source: null, extra: [], cursor: null });
  const [more, setMore] = useState(false);

  const extra = pagination.source === data ? pagination.extra : [];
  const cursor = pagination.source === data ? pagination.cursor : (data?.nextCursor ?? null);

  const allItems = [...(data?.items ?? []), ...extra];
  const availableListings = allItems.filter((item): item is ListingCardDTO => !isUnavailableFavorite(item));
  const unavailableFavorites = favorites ? allItems.filter(isUnavailableFavorite) : [];

  const filteredCourses = meta?.courses
    ? draft.department
      ? meta.courses.filter((course) => course.departmentId === draft.department)
      : meta.courses
    : [];

  const departmentNameById = new Map((meta?.departments ?? []).map((dept) => [dept.id, dept.name]));
  const courseNameById = new Map((meta?.courses ?? []).map((course) => [course.id, course.name]));

  const currentFilters = {
    q: urlQ,
    category: urlCategory,
    department: urlDepartment,
    course: urlCourse,
    materialType: activeMaterialType,
    condition: activeCondition,
    fileKind: activeFileKind,
  };

  const activeFilterChips: { key: string; label: string; removeHref: string }[] = [];
  if (!favorites && !own) {
    if (urlQ) {
      activeFilterChips.push({
        key: 'q',
        label: `Arama: “${urlQ}”`,
        removeHref: buildExploreHref({ ...currentFilters, q: '' }),
      });
    }
    if (urlCategory) {
      activeFilterChips.push({
        key: 'kategori',
        label: `Kategori: ${categoryLabel(urlCategory)}`,
        removeHref: buildExploreHref({ ...currentFilters, category: null }),
      });
    }
    if (urlDepartment) {
      activeFilterChips.push({
        key: 'department',
        label: `Bölüm: ${departmentNameById.get(urlDepartment) ?? 'Seçili bölüm'}`,
        removeHref: buildExploreHref({ ...currentFilters, department: '' }),
      });
    }
    if (urlCourse) {
      activeFilterChips.push({
        key: 'course',
        label: `Ders: ${courseNameById.get(urlCourse) ?? 'Seçili ders'}`,
        removeHref: buildExploreHref({ ...currentFilters, course: '' }),
      });
    }
    if (activeMaterialType) {
      activeFilterChips.push({
        key: 'materialType',
        label: `Materyal tipi: ${materialTypeLabel(activeMaterialType)}`,
        removeHref: buildExploreHref({
          ...currentFilters,
          materialType: null,
          condition: null,
          fileKind: null,
        }),
      });
    }
    if (activeCondition) {
      activeFilterChips.push({
        key: 'condition',
        label: `Durum: ${CONDITION_LABELS[activeCondition]}`,
        removeHref: buildExploreHref({ ...currentFilters, condition: null }),
      });
    }
    if (activeFileKind) {
      activeFilterChips.push({
        key: 'fileKind',
        label: `Dosya türü: ${fileKindLabel(activeFileKind)}`,
        removeHref: buildExploreHref({ ...currentFilters, fileKind: null }),
      });
    }
  }

  const hasActiveFilters = activeFilterChips.length > 0;
  const totalCount = data?.totalCount ?? allItems.length;

  async function toggleFavorite(id: string, nextValue?: boolean) {
    const item = availableListings.find((entry) => entry.id === id);
    const favorite = nextValue ?? !item?.isFavorite;
    setFavoriteBusyId(id);
    setNotice('');
    try {
      await request(`/api/favorites/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ favorite }),
      });
      await refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Favori durumu güncellenemedi.');
    } finally {
      setFavoriteBusyId(null);
    }
  }

  function handleDepartmentChange(nextDepartment: string) {
    let nextCourse = draft.course;
    if (nextDepartment && draft.course && meta?.courses) {
      const selectedCourse = meta.courses.find((course) => course.id === draft.course);
      if (selectedCourse && selectedCourse.departmentId !== nextDepartment) {
        nextCourse = '';
      }
    }
    patchDraft({ department: nextDepartment, course: nextCourse });
  }

  function handleCategoryChange(rawValue: string) {
    const nextCategory = parseCategoryParam(rawValue);
    const nextVisibility = getExploreFilterVisibility({
      category: nextCategory,
      materialType: draft.materialType,
    });
    patchDraft({
      category: nextCategory,
      materialType: nextVisibility.showMaterialType ? draft.materialType : null,
      condition: nextVisibility.showCondition ? draft.condition : null,
      fileKind: nextVisibility.showFileKind ? draft.fileKind : null,
    });
  }

  function handleMaterialTypeChange(rawValue: string) {
    const nextMaterialType = parseMaterialType(rawValue);
    const nextVisibility = getExploreFilterVisibility({
      category: draft.category,
      materialType: nextMaterialType,
    });
    patchDraft({
      materialType: nextMaterialType,
      condition: nextVisibility.showCondition ? draft.condition : null,
      fileKind: nextVisibility.showFileKind ? draft.fileKind : null,
    });
  }

  function handleFilterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const href = buildExploreHref({
      q: draft.q,
      category: draft.category,
      department: draft.department,
      course: draft.course,
      materialType: draft.materialType,
      condition: draft.condition,
      fileKind: draft.fileKind,
    });
    router.push(href);
    setShowFilters(false);
  }

  async function loadMore() {
    if (!cursor || more) return;
    setMore(true);
    setNotice('');
    try {
      const p = new URLSearchParams(apiQueryString);
      p.set('cursor', cursor);
      const next = await request<Results>(`${base}?${p.toString()}`);
      setPagination({
        source: data,
        extra: [...extra, ...(next.items as FavoriteItemDTO[])],
        cursor: next.nextCursor,
      });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Daha fazla ilan yüklenemedi.');
    } finally {
      setMore(false);
    }
  }

  const pageTitle = favorites
    ? 'Favorilerim'
    : own
      ? 'İlanlarım'
      : urlQ
        ? `“${urlQ}” için sonuçlar`
        : urlCategory
          ? categoryLabel(urlCategory)
          : 'Kampüsteki paylaşımları keşfet';

  const pageSubtitle = favorites
    ? 'Kaydettiğin akademik materyaller tek yerde.'
    : own
      ? 'Paylaşımlarını tek yerden yönet.'
      : 'Kitaplar, ders notları, araç gereçler ve dijital kaynaklar dayanışmayla el değiştiriyor.';

  return (
    <PageContainer>
      <section className="py-7 md:py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">
              AKDENİZ ÜNİVERSİTESİ · AKADEMİK PAYLAŞIM
            </p>
            <h1 className="mt-2 break-words text-3xl font-extrabold tracking-tight md:text-4xl">
              {pageTitle}
            </h1>
            <p className="mt-2 text-[var(--muted)]">{pageSubtitle}</p>
          </div>
          {own ? (
            <ButtonLink href="/ilan/yeni">
              <Plus size={18} aria-hidden="true" />
              İlan paylaş
            </ButtonLink>
          ) : !favorites ? (
            <Button
              variant="secondary"
              onClick={() => setShowFilters((open) => !open)}
              aria-expanded={showFilters}
              aria-controls="explore-filters-panel"
              className="md:hidden"
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
              Filtreler
              {activeFilterChips.length > 0 && (
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--navy)] px-1.5 py-0.5 text-xs font-bold text-white">
                  {activeFilterChips.length}
                </span>
              )}
            </Button>
          ) : null}
        </div>

        {!own && !favorites && (
          <>
            <nav
              aria-label="Kategoriler"
              className="mb-5 flex flex-wrap gap-2"
            >
              <Link
                href="/kesfet"
                aria-current={!urlCategory ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
                  !urlCategory
                    ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--navy-soft)]'
                }`}
              >
                Tümü
              </Link>
              {CATEGORY_DEFINITIONS.map((def) => {
                const isSelected = urlCategory === def.value;
                return (
                  <Link
                    key={def.value}
                    href={`/kesfet?kategori=${def.slug}`}
                    aria-current={isSelected ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
                      isSelected
                        ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--navy-soft)]'
                    }`}
                  >
                    {def.label}
                  </Link>
                );
              })}
            </nav>

            <form
              id="explore-filters-panel"
              onSubmit={handleFilterSubmit}
              className={`${showFilters ? 'block' : 'hidden md:block'} mb-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4`}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                <Input
                  name="q"
                  label="Ara"
                  placeholder="Kitap, ders notu, araç gereç veya ders…"
                  value={draft.q}
                  onChange={(e) => patchDraft({ q: e.target.value })}
                />

                <label className="campus-field">
                  <span className="campus-field__label">Kategori</span>
                  <select
                    name="kategori"
                    className="campus-input"
                    value={draft.category ? categoryToSlug(draft.category) : ''}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                  >
                    <option value="">Tüm kategoriler</option>
                    {CATEGORY_DEFINITIONS.map((def) => (
                      <option key={def.value} value={def.slug}>
                        {def.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="campus-field">
                  <span className="campus-field__label">Bölüm</span>
                  <select
                    name="department"
                    className="campus-input"
                    value={draft.department}
                    onChange={(e) => handleDepartmentChange(e.target.value)}
                  >
                    <option value="">Tüm bölümler</option>
                    {meta?.departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="campus-field">
                  <span className="campus-field__label">Ders</span>
                  <select
                    name="course"
                    className="campus-input"
                    value={draft.course}
                    onChange={(e) => patchDraft({ course: e.target.value })}
                  >
                    <option value="">Tüm dersler</option>
                    {filteredCourses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </select>
                </label>

                {formVisibility.showMaterialType && (
                  <label className="campus-field">
                    <span className="campus-field__label">Materyal tipi</span>
                    <select
                      name="materialType"
                      className="campus-input"
                      value={draft.materialType ?? ''}
                      onChange={(e) => handleMaterialTypeChange(e.target.value)}
                    >
                      <option value="">Tümü (Fiziksel ve Dijital)</option>
                      {LISTING_MATERIAL_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {materialTypeLabel(type)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {formVisibility.showCondition && (
                  <label className="campus-field">
                    <span className="campus-field__label">Kullanım durumu</span>
                    <select
                      name="condition"
                      className="campus-input"
                      value={draft.condition ?? ''}
                      onChange={(e) => patchDraft({ condition: parseCondition(e.target.value) })}
                    >
                      <option value="">Tüm durumlar</option>
                      <option value="LIKE_NEW">Yeni gibi</option>
                      <option value="GOOD">İyi</option>
                      <option value="FAIR">Kullanılmış</option>
                    </select>
                  </label>
                )}

                {formVisibility.showFileKind && (
                  <label className="campus-field">
                    <span className="campus-field__label">Dosya türü</span>
                    <select
                      name="fileKind"
                      className="campus-input"
                      value={draft.fileKind ?? ''}
                      onChange={(e) => patchDraft({ fileKind: parseFileKind(e.target.value) })}
                    >
                      <option value="">Tüm dosya türleri</option>
                      {LISTING_FILE_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {fileKindLabel(kind)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-1">
                  <Button type="submit">Uygula</Button>
                  {hasActiveFilters && (
                    <ButtonLink href="/kesfet" variant="ghost">
                      Filtreleri temizle
                    </ButtonLink>
                  )}
                </div>
              </div>
            </form>

            {hasActiveFilters && (
              <div className="mb-5 flex flex-wrap items-center gap-2" aria-label="Aktif filtreler">
                {activeFilterChips.map((chip) => (
                  <Link
                    key={chip.key}
                    href={chip.removeHref}
                    aria-label={`${chip.label} filtresini kaldır`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--navy-soft)]"
                  >
                    <span className="break-words">{chip.label}</span>
                    <X size={15} aria-hidden="true" className="shrink-0" />
                  </Link>
                ))}
                <Link
                  href="/kesfet"
                  className="inline-flex min-h-[44px] items-center px-3 text-sm font-bold text-[var(--navy)] underline underline-offset-4"
                >
                  Filtreleri temizle
                </Link>
              </div>
            )}
          </>
        )}

        {guest && (
          <GuestLoginCta
            next={`/kesfet${paramsKey ? `?${paramsKey}` : ''}`}
            className="mb-6"
          >
            Kampüsteki paylaşımları inceleyebilirsin. Talip olmak, dijital kaynak indirmek, mesaj göndermek ve favorilemek için öğrenci e-postanla giriş yap.
          </GuestLoginCta>
        )}

        {notice && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {notice}
          </p>
        )}

        {error ? (
          <ResourceError error={error} retry={refresh} />
        ) : loading ? (
          <div role="status" className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-xl bg-[var(--surface)]" />
            ))}
            <span className="sr-only">İlanlar yükleniyor</span>
          </div>
        ) : allItems.length > 0 ? (
          <>
            <p className="mb-4 text-sm font-medium text-[var(--muted)]">
              {favorites ? `${allItems.length} kayıtlı ilan` : `${totalCount} sonuç bulundu`}
            </p>

            {availableListings.length > 0 && (
              <ListingGrid
                listings={availableListings}
                onFavoriteToggle={own || guest ? undefined : (id) => void toggleFavorite(id)}
              />
            )}

            {unavailableFavorites.length > 0 && (
              <section
                aria-label="Artık yayında olmayan favoriler"
                className={availableListings.length > 0 ? 'mt-8 space-y-3' : 'space-y-3'}
              >
                <h2 className="text-base font-bold text-[var(--muted)]">Artık yayında olmayan ilanlar</h2>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {unavailableFavorites.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                    >
                      <span className="text-sm font-semibold text-[var(--muted)]">Artık yayında değil</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={favoriteBusyId === item.id}
                        onClick={() => void toggleFavorite(item.id, false)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                        Kaldır
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {cursor && (
              <div className="mt-8 text-center">
                <Button variant="secondary" disabled={more} onClick={() => void loadMore()}>
                  {more ? 'Yükleniyor…' : 'Daha fazla göster'}
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
            <BookOpen className="mx-auto mb-4 text-[var(--navy)]" size={36} aria-hidden="true" />
            <h2 className="text-2xl font-bold">
              {favorites
                ? 'Henüz kaydettiğin ilan yok'
                : own
                  ? 'Henüz ilanın yok'
                  : 'Bu kriterlere uygun materyal bulunamadı'}
            </h2>
            <p className="mx-auto my-4 max-w-md text-[var(--muted)]">
              {favorites
                ? 'Beğendiğin akademik materyalleri kaydet, dilediğin zaman tek yerden ulaş.'
                : own
                  ? 'Kitap, ders notu, araç gereç veya dijital kaynağını kampüsle paylaş.'
                  : hasActiveFilters
                    ? 'Farklı bir kelime deneyebilir veya aktif filtreleri temizleyebilirsin.'
                    : 'Henüz yayında paylaşım bulunmuyor. İlk materyali sen paylaşabilirsin.'}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {favorites ? (
                <ButtonLink href="/kesfet">
                  İlanları keşfet
                  <ArrowRight size={18} aria-hidden="true" />
                </ButtonLink>
              ) : own ? (
                <ButtonLink href="/ilan/yeni">
                  İlan paylaş
                  <ArrowRight size={18} aria-hidden="true" />
                </ButtonLink>
              ) : hasActiveFilters ? (
                <ButtonLink href="/kesfet">
                  Filtreleri temizle
                  <ArrowRight size={18} aria-hidden="true" />
                </ButtonLink>
              ) : (
                <>
                  <ButtonLink href="/kesfet" variant="secondary">
                    Tüm ilanları keşfet
                  </ButtonLink>
                  <ButtonLink href="/ilan/yeni">
                    <Plus size={18} aria-hidden="true" />
                    İlan paylaş
                  </ButtonLink>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </PageContainer>
  );
}
