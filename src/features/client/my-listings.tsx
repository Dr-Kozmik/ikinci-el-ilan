'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  AsyncState,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  PageContainer,
  StatusBadge,
  type StatusTone,
} from '@/components/ui';
import type {
  ListingCardDTO,
  OwnListingCountsDTO,
  OwnListingPageDTO,
  OwnListingTab,
} from '@/features/listings/contracts';
import { ClientError, request } from './api';
import { useResource } from './resource';

type TabValue = '' | OwnListingTab;
type StateAction = 'REOPEN' | 'ARCHIVE';

const TABS: { value: TabValue; label: string; emptyTitle: string; emptyDescription: string }[] = [
  {
    value: '',
    label: 'Tümü',
    emptyTitle: 'Henüz ilanın yok',
    emptyDescription: 'Bir fotoğrafla başla, kitabına kampüste yeni bir sahip bul.',
  },
  {
    value: 'drafts',
    label: 'Taslaklar',
    emptyTitle: 'Taslak ilanın yok',
    emptyDescription: 'Yarım bıraktığın veya henüz onaya göndermediğin ilanlar burada görünür.',
  },
  {
    value: 'pending',
    label: 'Onay bekleyenler',
    emptyTitle: 'Onay bekleyen ilanın yok',
    emptyDescription: 'Onaya gönderdiğin ilanlar yönetici incelemesi bitene kadar burada listelenir.',
  },
  {
    value: 'rejected',
    label: 'Reddedilenler',
    emptyTitle: 'Reddedilen ilanın yok',
    emptyDescription: 'Düzenleme gerektiren veya reddedilen ilanlar gerekçesiyle birlikte burada görünür.',
  },
  {
    value: 'live',
    label: 'Yayındakiler',
    emptyTitle: 'Yayında ilanın yok',
    emptyDescription: 'Yönetici tarafından onaylanan aktif ilanların burada yer alır.',
  },
  {
    value: 'in_delivery',
    label: 'Teslim sürecinde',
    emptyTitle: 'Teslim sürecinde ilanın yok',
    emptyDescription: 'Bir talebi kabul edip ayırdığın kitaplar bu sekmede yer alır.',
  },
  {
    value: 'done',
    label: 'Tamamlananlar',
    emptyTitle: 'Tamamlanan ilanın yok',
    emptyDescription: 'Teslimi tamamlanan veya arşivlediğin ilanlar burada listelenir.',
  },
  {
    value: 'removed',
    label: 'Kaldırılanlar',
    emptyTitle: 'Kaldırılan ilanın yok',
    emptyDescription: 'Moderasyon tarafından yayından kaldırılan ilanlar gerekçesiyle burada görünür.',
  },
];

const VALID_TABS = new Set<string>(TABS.map((tab) => tab.value));

const LEGACY_STATUS_TO_TAB: Record<string, TabValue> = {
  DRAFT: 'drafts',
  ACTIVE: 'live',
  RESERVED: 'in_delivery',
  SOLD: 'done',
  ARCHIVED: 'done',
  HIDDEN: 'removed',
};

const trDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

function formatTrDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return trDateFormatter.format(parsed);
}

function formatModeLabel(priceMode: string): string {
  return priceMode === 'SWAP' ? 'Takas' : 'Karşılıksız';
}

function tabCount(counts: OwnListingCountsDTO | undefined, value: TabValue): number | null {
  if (!counts) return null;
  if (value === '') {
    return (
      counts.drafts +
      counts.pending +
      counts.rejected +
      counts.live +
      counts.in_delivery +
      counts.done +
      counts.removed
    );
  }
  return counts[value];
}

function resolveCardStatus(item: ListingCardDTO): { label: string; tone: StatusTone } {
  if (item.moderationStatus === 'REMOVED' || item.status === 'HIDDEN') {
    return { label: 'Yayından kaldırıldı', tone: 'negative' };
  }
  if (item.moderationStatus === 'DRAFT' || (!item.moderationStatus && item.status === 'DRAFT')) {
    return { label: 'Taslak', tone: 'neutral' };
  }
  if (item.moderationStatus === 'PENDING') {
    return { label: 'İnceleniyor', tone: 'attention' };
  }
  if (item.moderationStatus === 'REJECTED') {
    return { label: 'Reddedildi', tone: 'negative' };
  }
  switch (item.status) {
    case 'ACTIVE':
      return { label: 'Yayında', tone: 'positive' };
    case 'RESERVED':
      return { label: 'Teslim sürecinde', tone: 'attention' };
    case 'SOLD':
      return { label: 'Tamamlandı', tone: 'neutral' };
    case 'ARCHIVED':
      return { label: 'Arşivlendi', tone: 'neutral' };
    default:
      return { label: 'Taslak', tone: 'neutral' };
  }
}

function actionSuccessMessage(action: StateAction): string {
  switch (action) {
    case 'REOPEN':
      return 'İlan yeniden yayına açıldı.';
    case 'ARCHIVE':
      return 'İlan arşivlendi.';
  }
}

export function MyListings({ basePath = '/ilanlarim' }: { basePath?: '/ilanlarim' | '/profil/ilanlarim' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get('tab') ?? '';
  const rawStatus = searchParams.get('status') ?? '';
  const activeTabValue: TabValue = VALID_TABS.has(rawTab)
    ? (rawTab as TabValue)
    : (LEGACY_STATUS_TO_TAB[rawStatus] ?? '');
  const activeTab = TABS.find((tab) => tab.value === activeTabValue) ?? TABS[0];

  const queryUrl = activeTabValue
    ? `/api/me/listings?tab=${encodeURIComponent(activeTabValue)}`
    : '/api/me/listings';
  const { data, error, loading, refresh } = useResource<OwnListingPageDTO>(queryUrl);

  const [pagination, setPagination] = useState<{
    base: OwnListingPageDTO | null;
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

  async function submitDraft(listingId: string) {
    setBusyId(listingId);
    setActionError('');
    setNotice('');
    try {
      await request(`/api/listings/${encodeURIComponent(listingId)}/submit`, {
        method: 'POST',
        body: '{}',
      });
      setNotice('İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.');
      await refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
        return;
      }
      setActionError(
        failure instanceof ClientError
          ? `${failure.message} Eksik alanları düzenle sayfasından tamamlayabilirsin.`
          : 'İlan onaya gönderilemedi.',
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
      if (activeTabValue) params.set('tab', activeTabValue);
      params.set('cursor', nextCursor);
      const nextPage = await request<OwnListingPageDTO>(`/api/me/listings?${params.toString()}`);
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
            İlanlarını onaya gönder, inceleme durumunu takip et, talipleri gör ve teslim sürecini yönet.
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
          const isCurrent = tab.value === activeTabValue;
          const href = tab.value ? `${basePath}?tab=${tab.value}` : basePath;
          const count = tabCount(data?.counts, tab.value);
          return (
            <Link
              key={tab.value || 'ALL'}
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-bold transition-colors ${
                isCurrent
                  ? 'border-[var(--forest)] bg-[var(--forest)] text-white'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[#a6beb3] hover:bg-[var(--forest-light)]'
              }`}
            >
              <span>{tab.label}</span>
              {count !== null && (
                <span
                  className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold ${
                    isCurrent ? 'bg-white/20 text-white' : 'bg-white text-[var(--forest)]'
                  }`}
                >
                  {count}
                </span>
              )}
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
          <Check size={18} className="shrink-0" aria-hidden="true" />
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
              {activeTabValue && (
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
            const statusBadge = resolveCardStatus(item);
            const submittedLabel = formatTrDate(item.submittedAt);
            const publishedLabel = formatTrDate(item.publishedAt);

            const isRemoved = item.moderationStatus === 'REMOVED' || item.status === 'HIDDEN';
            const isDraft = !isRemoved && (item.moderationStatus === 'DRAFT' || (!item.moderationStatus && item.status === 'DRAFT'));
            const isPending = !isRemoved && item.moderationStatus === 'PENDING';
            const isRejected = !isRemoved && item.moderationStatus === 'REJECTED';
            const isApproved = !isRemoved && item.moderationStatus === 'APPROVED';

            return (
              <Card key={item.id} className="grid gap-4 sm:grid-cols-[176px_minmax(0,1fr)]">
                <Link
                  href={`/ilan/${encodeURIComponent(item.id)}`}
                  className="block aspect-[4/3] overflow-hidden rounded-lg bg-[var(--forest-light)]"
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
                      <StatusBadge label={statusBadge.label} tone={statusBadge.tone} />
                      <StatusBadge status={item.condition} />
                      {item.hasPendingEdit && (
                        <StatusBadge label="Düzenleme onay bekliyor" tone="attention" />
                      )}
                    </div>

                    <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight">
                      <Link href={`/ilan/${encodeURIComponent(item.id)}`} className="hover:underline">
                        {item.title || 'İsimsiz taslak'}
                      </Link>
                    </h2>

                    <p className="mt-1 text-xl font-extrabold text-[var(--forest-deep)]">
                      {formatModeLabel(item.priceMode)}
                    </p>

                    {(item.courseName || item.departmentName) && (
                      <p className="mt-1 break-words text-xs text-[var(--muted)]">
                        {[item.courseName, item.departmentName].filter(Boolean).join(' · ')}
                      </p>
                    )}

                    {(submittedLabel || publishedLabel) && (
                      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                        {submittedLabel && <span>Gönderim: {submittedLabel}</span>}
                        {publishedLabel && <span>Yayın: {publishedLabel}</span>}
                      </p>
                    )}

                    {isRejected && item.rejectionReason && (
                      <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
                        <p className="flex items-start gap-2 break-words">
                          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-semibold">Red gerekçesi:</span> {item.rejectionReason}
                          </span>
                        </p>
                      </div>
                    )}

                    {isRemoved && item.removalReason && (
                      <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
                        <p className="flex items-start gap-2 break-words">
                          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-semibold">Kaldırma gerekçesi:</span> {item.removalReason}
                          </span>
                        </p>
                      </div>
                    )}

                    {isApproved && !item.hasPendingEdit && item.lastRejectedEditReason && (
                      <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
                        <p className="flex items-start gap-2 break-words">
                          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-semibold">Reddedilen düzenleme gerekçesi:</span>{' '}
                            {item.lastRejectedEditReason}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                    {isDraft && (
                      <>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}/duzenle`}
                          variant="secondary"
                          size="sm"
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Düzenle
                        </ButtonLink>
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void submitDraft(item.id)}
                        >
                          <Send size={16} aria-hidden="true" />
                          {isBusy ? 'Gönderiliyor…' : 'Onaya gönder'}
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

                    {isPending && (
                      <>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}/duzenle`}
                          variant="secondary"
                          size="sm"
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Düzenle
                        </ButtonLink>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}`}
                          variant="ghost"
                          size="sm"
                        >
                          İlanı görüntüle
                        </ButtonLink>
                      </>
                    )}

                    {isRejected && (
                      <>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}/duzenle`}
                          size="sm"
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Düzenle ve tekrar gönder
                        </ButtonLink>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}`}
                          variant="ghost"
                          size="sm"
                        >
                          İlanı görüntüle
                        </ButtonLink>
                      </>
                    )}

                    {isApproved && item.status === 'ACTIVE' && (
                      <>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}/duzenle`}
                          variant="secondary"
                          size="sm"
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Düzenle
                        </ButtonLink>
                        <ButtonLink
                          href={`/ilan/${encodeURIComponent(item.id)}`}
                          variant="secondary"
                          size="sm"
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          Talipler ve teslim
                        </ButtonLink>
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

                    {isApproved && item.status === 'RESERVED' && (
                      <>
                        <ButtonLink href={`/ilan/${encodeURIComponent(item.id)}`} size="sm">
                          <CheckCircle2 size={16} aria-hidden="true" />
                          Teslimi onayla
                        </ButtonLink>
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

                    {((isApproved && (item.status === 'SOLD' || item.status === 'ARCHIVED')) || isRemoved) && (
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
