'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AsyncState,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  PageContainer,
  StatusBadge,
} from '@/components/ui';
import type { ListingCardDTO, ListingStatus } from '@/components/listing-card';
import { ClientError, money, request } from './api';
import { useResource } from './resource';

type OwnListingsResponse = {
  items: ListingCardDTO[];
  nextCursor: string | null;
};

type StateAction = 'RESERVE' | 'SOLD' | 'REOPEN' | 'ARCHIVE';

const TABS: { value: '' | ListingStatus; label: string; emptyTitle: string; emptyDescription: string }[] = [
  {
    value: '',
    label: 'Tümü',
    emptyTitle: 'Henüz ilanın yok',
    emptyDescription: 'Bir fotoğrafla başla, kitabına kampüste yeni bir sahip bul.',
  },
  {
    value: 'DRAFT',
    label: 'Taslak',
    emptyTitle: 'Taslak ilanın yok',
    emptyDescription: 'Yarım bıraktığın veya yayınlamadan kaydettiğin ilanlar burada görünür.',
  },
  {
    value: 'ACTIVE',
    label: 'Yayında',
    emptyTitle: 'Yayında ilanın yok',
    emptyDescription: 'Kampüsteki arkadaşlarının görebileceği yeni bir kitap ilanı ekleyebilirsin.',
  },
  {
    value: 'RESERVED',
    label: 'Ayrıldı',
    emptyTitle: 'Ayrılmış ilanın yok',
    emptyDescription: 'Kabul edilen bir tekliften sonra rezerve ettiğin ilanlar bu sekmede yer alır.',
  },
  {
    value: 'SOLD',
    label: 'Satıldı',
    emptyTitle: 'Satılmış ilanın yok',
    emptyDescription: 'Satışını tamamladığın ilanlar burada arşivlenir.',
  },
  {
    value: 'ARCHIVED',
    label: 'Arşivlendi',
    emptyTitle: 'Arşivlenmiş ilanın yok',
    emptyDescription: 'Yayından kaldırdığın ilanları bu sekmeden takip edebilirsin.',
  },
];

const VALID_TAB_STATUSES = new Set<string>(TABS.map((tab) => tab.value));

function formatPriceLabel(priceKurus: number | null): string {
  if (priceKurus === null) return 'Fiyat belirtilmemiş';
  if (priceKurus === 0) return 'Ücretsiz';
  return money(priceKurus);
}

function actionSuccessMessage(action: StateAction): string {
  switch (action) {
    case 'RESERVE':
      return 'İlan rezerve edildi.';
    case 'SOLD':
      return 'İlan satıldı olarak işaretlendi.';
    case 'REOPEN':
      return 'İlan yeniden yayına açıldı.';
    case 'ARCHIVE':
      return 'İlan arşivlendi.';
  }
}

export function MyListings({ basePath = '/ilanlarim' }: { basePath?: '/ilanlarim' | '/profil/ilanlarim' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawStatus = searchParams.get('status') ?? '';
  const activeStatus = VALID_TAB_STATUSES.has(rawStatus) ? (rawStatus as '' | ListingStatus) : '';
  const activeTab = TABS.find((tab) => tab.value === activeStatus) ?? TABS[0];

  const queryUrl = activeStatus ? `/api/me/listings?status=${encodeURIComponent(activeStatus)}` : '/api/me/listings';
  const { data, error, loading, refresh } = useResource<OwnListingsResponse>(queryUrl);

  const [pagination, setPagination] = useState<{
    base: OwnListingsResponse | null;
    extraItems: ListingCardDTO[];
    nextCursor: string | null;
  }>({ base: null, extraItems: [], nextCursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const extraItems = pagination.base === data ? pagination.extraItems : [];
  const nextCursor = pagination.base === data ? pagination.nextCursor : (data?.nextCursor ?? null);

  useEffect(() => {
    if (!error) return;
    if (error.status === 401) {
      router.replace('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
    } else if (error.status === 403 && error.code === 'PROFILE_REQUIRED') {
      router.replace('/profil/olustur?next=' + encodeURIComponent('/profil/ilanlarim'));
    }
  }, [error, router]);

  const items = [...(data?.items ?? []), ...extraItems];

  async function runStateAction(listingId: string, action: StateAction) {
    setBusyId(listingId);
    setActionError('');
    setNotice('');
    try {
      await request(`/api/listings/${encodeURIComponent(listingId)}/state`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setNotice(actionSuccessMessage(action));
      await refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
        return;
      }
      setActionError(failure instanceof ClientError ? failure.message : 'İşlem tamamlanamadı. Tekrar dene.');
    } finally {
      setBusyId(null);
    }
  }

  async function publishDraft(listingId: string) {
    setBusyId(listingId);
    setActionError('');
    setNotice('');
    try {
      await request(`/api/listings/${encodeURIComponent(listingId)}/publish`, {
        method: 'POST',
        body: '{}',
      });
      setNotice('Taslak ilan yayına alındı.');
      await refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
        return;
      }
      setActionError(
        failure instanceof ClientError
          ? `${failure.message} Eksik alanları düzenle sayfasından tamamlayabilirsin.`
          : 'Taslak yayınlanamadı.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function deleteDraft(listingId: string) {
    setBusyId(listingId);
    setActionError('');
    setNotice('');
    try {
      await request(`/api/listings/${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      setNotice('Taslak ilan silindi.');
      await refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
        return;
      }
      setActionError(failure instanceof ClientError ? failure.message : 'Taslak silinemedi.');
    } finally {
      setBusyId(null);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setActionError('');
    try {
      const params = new URLSearchParams();
      if (activeStatus) params.set('status', activeStatus);
      params.set('cursor', nextCursor);
      const nextPage = await request<OwnListingsResponse>(`/api/me/listings?${params.toString()}`);
      setPagination({
        base: data,
        extraItems: [...extraItems, ...nextPage.items],
        nextCursor: nextPage.nextCursor,
      });
    } catch (failure) {
      setActionError(failure instanceof ClientError ? failure.message : 'Daha fazla ilan yüklenemedi.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <PageContainer className="py-7 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--forest)]">
            AKDENİZ ÜNİVERSİTESİ · İLAN YÖNETİMİ
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">İlanlarım</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            İlan durumlarını güncelle, anlaşma sonrası rezerve et veya satıldı olarak işaretle.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/profil" variant="secondary">
            Profilim
          </ButtonLink>
          <ButtonLink href="/ilan/yeni">
            <Plus size={18} aria-hidden="true" />
            Yeni ilan ver
          </ButtonLink>
        </div>
      </div>

      <nav aria-label="İlan durum sekmeleri" className="mb-6 flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const isCurrent = tab.value === activeStatus;
          const href = tab.value ? `${basePath}?status=${tab.value}` : basePath;
          return (
            <Link
              key={tab.value || 'ALL'}
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-lg border px-4 py-2 text-sm font-bold transition-colors ${
                isCurrent
                  ? 'border-[var(--forest)] bg-[var(--forest)] text-white'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[#a6beb3] hover:bg-[var(--forest-light)]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {actionError && (
        <p role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-5 flex items-center gap-2 rounded-lg border border-green-200 bg-[#eaf3cc] px-4 py-3 text-sm font-semibold text-[#233512]"
        >
          <Check size={18} aria-hidden="true" />
          {notice}
        </p>
      )}

      {error ? (
        <AsyncState
          status={error.status === 0 ? 'offline' : error.status === 403 ? 'forbidden' : 'error'}
          title={
            error.status === 401
              ? 'Devam etmek için giriş yap'
              : error.status === 403 && error.code === 'PROFILE_REQUIRED'
                ? 'Önce profilini tamamla'
                : 'İlanlar yüklenemedi'
          }
          description={error.message}
          action={
            error.status === 401 ? (
              <ButtonLink href="/giris?next=%2Fprofil%2Filanlarim">Giriş yap</ButtonLink>
            ) : error.status === 403 && error.code === 'PROFILE_REQUIRED' ? (
              <ButtonLink href="/profil/olustur?next=%2Fprofil%2Filanlarim">Profili tamamla</ButtonLink>
            ) : (
              <Button variant="secondary" onClick={() => void refresh()}>
                Tekrar dene
              </Button>
            )
          }
        />
      ) : loading ? (
        <div role="status" className="grid gap-4">
          {[1, 2, 3].map((row) => (
            <Card key={row} className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
              <div className="campus-skeleton aspect-[4/3] w-full" />
              <div className="grid content-center gap-3">
                <div className="campus-skeleton h-6 w-2/3" />
                <div className="campus-skeleton h-4 w-1/3" />
                <div className="campus-skeleton h-10 w-1/2" />
              </div>
            </Card>
          ))}
          <span className="sr-only">İlanlar yükleniyor…</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<BookOpen />}
          title={activeTab.emptyTitle}
          description={activeTab.emptyDescription}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/ilan/yeni">
                <Plus size={18} aria-hidden="true" />
                İlan oluştur
              </ButtonLink>
              {activeStatus && (
                <ButtonLink href={basePath} variant="secondary">
                  Tüm ilanları gör
                </ButtonLink>
              )}
            </div>
          }
        />
      ) : (
        <div className="grid gap-4">
          <p className="text-sm text-[var(--muted)]">{items.length} ilan listeleniyor</p>

          {items.map((item) => {
            const isBusy = busyId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;

            return (
              <Card key={item.id} className="grid gap-4 sm:grid-cols-[176px_minmax(0,1fr)]">
                <Link
                  href={`/ilan/${encodeURIComponent(item.id)}`}
                  className="block overflow-hidden rounded-lg bg-[var(--forest-light)] aspect-[4/3]"
                >
                  {item.imageUrl ? (
                    // Private image URLs rely on the authenticated browser session.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.title || 'İlan fotoğrafı'}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-[#4a7464]" aria-hidden="true">
                      <BookOpen size={36} strokeWidth={1.3} />
                    </div>
                  )}
                </Link>

                <div className="flex min-w-0 flex-col justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} />
                      <StatusBadge status={item.condition} />
                    </div>
                    <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight">
                      <Link
                        href={`/ilan/${encodeURIComponent(item.id)}`}
                        className="hover:underline"
                      >
                        {item.title || 'İsimsiz taslak'}
                      </Link>
                    </h2>
                    <p className="mt-1 text-xl font-extrabold text-[var(--forest-deep)]">
                      {formatPriceLabel(item.priceKurus)}
                    </p>
                    {(item.courseName || item.departmentName) && (
                      <p className="mt-1 break-words text-xs text-[var(--muted)]">
                        {[item.courseName, item.departmentName].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                    {(item.status === 'DRAFT' || item.status === 'ACTIVE') && (
                      <ButtonLink
                        href={`/ilan/${encodeURIComponent(item.id)}/duzenle`}
                        variant="secondary"
                        size="sm"
                      >
                        <Pencil size={16} aria-hidden="true" />
                        Düzenle
                      </ButtonLink>
                    )}

                    {item.status === 'DRAFT' && (
                      <>
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void publishDraft(item.id)}
                        >
                          <Upload size={16} aria-hidden="true" />
                          {isBusy ? 'Yayınlanıyor…' : 'Yayınla'}
                        </Button>
                        {isConfirmingDelete ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="forest"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void deleteDraft(item.id)}
                            >
                              {isBusy ? 'Siliniyor…' : 'Silmeyi onayla'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Vazgeç
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                            Taslağı sil
                          </Button>
                        )}
                      </>
                    )}

                    {item.status === 'ACTIVE' && (
                      <>
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void runStateAction(item.id, 'RESERVE')}
                        >
                          <Clock size={16} aria-hidden="true" />
                          Rezerve et
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void runStateAction(item.id, 'SOLD')}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          Satıldı
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void runStateAction(item.id, 'ARCHIVE')}
                        >
                          <Archive size={16} aria-hidden="true" />
                          Arşivle
                        </Button>
                      </>
                    )}

                    {item.status === 'RESERVED' && (
                      <>
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void runStateAction(item.id, 'SOLD')}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          Satıldı olarak işaretle
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void runStateAction(item.id, 'REOPEN')}
                        >
                          <RotateCcw size={16} aria-hidden="true" />
                          Yeniden aç
                        </Button>
                      </>
                    )}

                    {(item.status === 'SOLD' || item.status === 'ARCHIVED' || item.status === 'HIDDEN') && (
                      <ButtonLink
                        href={`/ilan/${encodeURIComponent(item.id)}`}
                        variant="secondary"
                        size="sm"
                      >
                        İlanı görüntüle
                      </ButtonLink>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}

          {nextCursor && (
            <div className="pt-4 text-center">
              <Button variant="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? 'Yükleniyor…' : 'Daha fazla ilan göster'}
              </Button>
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
}
