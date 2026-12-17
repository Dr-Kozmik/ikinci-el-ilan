'use client';

import { useEffect, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Inbox,
  MessageSquare,
  Send,
  XCircle,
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
import type { OfferStatus } from '@/generated/prisma/client';
import { categoryShortLabel } from '@/features/listings/categories';
import type {
  OfferDirection,
  OwnOfferItemDTO,
  OwnOffersPageDTO,
} from '@/features/offers/contracts';
import { ClientError, request } from './api';
import { AvatarBadge } from './avatar';
import { useResource } from './resource';

type OfferActionKind = 'accept' | 'reject' | 'withdraw' | 'cancel';

const trDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

function formatTrDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return trDateFormatter.format(parsed);
}

function resolveOfferStatusBadge(status: OfferStatus): { label: string; tone: StatusTone } {
  switch (status) {
    case 'PENDING':
      return { label: 'Bekliyor', tone: 'attention' };
    case 'ACCEPTED':
      return { label: 'Kabul edildi', tone: 'positive' };
    case 'REJECTED':
      return { label: 'Reddedildi', tone: 'negative' };
    case 'WITHDRAWN':
      return { label: 'Geri çekildi', tone: 'neutral' };
    case 'CANCELED':
      return { label: 'İptal edildi', tone: 'neutral' };
    case 'SUPERSEDED':
      return { label: 'Güncellendi', tone: 'neutral' };
  }
}

function resolveHandoverNote(item: OwnOfferItemDTO): string | null {
  if (item.status !== 'ACCEPTED') return null;
  if (item.deliveredAt && item.receivedAt) {
    return 'Teslim her iki tarafça onaylandı.';
  }
  if (item.deliveredAt) {
    return 'Paylaşan teslim etti olarak işaretledi; alıcı onayı bekleniyor.';
  }
  if (item.receivedAt) {
    return 'Talep eden teslim aldı olarak işaretledi; paylaşan onayı bekleniyor.';
  }
  return 'Buluşma ve teslim detaylarını sohbetten planlayabilirsiniz.';
}

function actionSuccessNotice(action: OfferActionKind): string {
  switch (action) {
    case 'accept':
      return 'Talep kabul edildi. Materyal bu öğrenciye ayrıldı.';
    case 'reject':
      return 'Talep reddedildi.';
    case 'withdraw':
      return 'Talebin iptal edildi.';
    case 'cancel':
      return 'Anlaşma iptal edildi ve ilan yeniden açıldı.';
  }
}

export function MyOffersWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawDirection = searchParams.get('direction');
  const rawYon = searchParams.get('yon');
  const direction: OfferDirection =
    rawDirection === 'outgoing' || (!rawDirection && rawYon === 'gonderilen')
      ? 'outgoing'
      : 'incoming';

  const queryUrl = `/api/me/offers?direction=${encodeURIComponent(direction)}`;
  const { data, error, loading, refresh } = useResource<OwnOffersPageDTO>(queryUrl);

  const [pagination, setPagination] = useState<{
    base: OwnOffersPageDTO | null;
    extraItems: OwnOfferItemDTO[];
    nextCursor: string | null;
  }>({ base: null, extraItems: [], nextCursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyAction, setBusyAction] = useState<{ offerId: string; action: OfferActionKind } | null>(
    null,
  );
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const extraItems = pagination.base === data ? pagination.extraItems : [];
  const nextCursor = pagination.base === data ? pagination.nextCursor : (data?.nextCursor ?? null);
  const items = [...(data?.items ?? []), ...extraItems];

  useEffect(() => {
    if (!error) return;
    if (error.status === 401) {
      router.replace('/giris?next=' + encodeURIComponent('/profil/talepler'));
    } else if (error.status === 403 && error.code === 'PROFILE_REQUIRED') {
      router.replace('/profil/olustur?next=' + encodeURIComponent('/profil/talepler'));
    }
  }, [error, router]);

  function selectDirection(nextDirection: OfferDirection) {
    if (nextDirection === direction) return;
    setNotice('');
    setActionError('');
    router.push(`/profil/talepler?direction=${nextDirection}`);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: OfferDirection) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const target: OfferDirection = current === 'incoming' ? 'outgoing' : 'incoming';
      selectDirection(target);
      const nextButton = document.getElementById(`offers-tab-${target}`);
      nextButton?.focus();
    }
  }

  async function runOfferAction(offerId: string, action: OfferActionKind) {
    setBusyAction({ offerId, action });
    setActionError('');
    setNotice('');
    try {
      await request(`/api/offers/${encodeURIComponent(offerId)}/${action}`, {
        method: 'POST',
      });
      setNotice(actionSuccessNotice(action));
      await refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil/talepler'));
        return;
      }
      setActionError(
        failure instanceof ClientError
          ? failure.message
          : 'İşlem tamamlanamadı. Lütfen tekrar dene.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setActionError('');
    try {
      const params = new URLSearchParams({
        direction,
        cursor: nextCursor,
      });
      const nextPage = await request<OwnOffersPageDTO>(`/api/me/offers?${params.toString()}`);
      setPagination({
        base: data,
        extraItems: [...extraItems, ...nextPage.items],
        nextCursor: nextPage.nextCursor,
      });
    } catch (failure) {
      setActionError(
        failure instanceof ClientError ? failure.message : 'Daha fazla talep yüklenemedi.',
      );
    } finally {
      setLoadingMore(false);
    }
  }

  const incomingCount = data?.counts.incoming ?? null;
  const outgoingCount = data?.counts.outgoing ?? null;

  return (
    <PageContainer className="py-7 md:py-10">
      <nav aria-label="Gezinti yolu" className="mb-4">
        <Link
          href="/profil"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-[var(--navy)] hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Profilime dön
        </Link>
      </nav>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">
            AKDENİZ ÜNİVERSİTESİ · PAYLAŞIM TALEPLERİ
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--navy)] md:text-4xl">
            Taleplerim
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            İlanlarına gelen talepleri değerlendir veya başka materyallere gönderdiğin talepleri
            takip et.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/profil/ilanlarim" variant="secondary">
            İlanlarım
          </ButtonLink>
          <ButtonLink href="/kesfet" variant="secondary">
            İlanları keşfet
          </ButtonLink>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Talep yönü"
        className="mb-6 flex flex-wrap gap-2"
      >
        <button
          id="offers-tab-incoming"
          type="button"
          role="tab"
          aria-selected={direction === 'incoming'}
          aria-controls="offers-tabpanel"
          tabIndex={direction === 'incoming' ? 0 : -1}
          onClick={() => selectDirection('incoming')}
          onKeyDown={(event) => handleTabKeyDown(event, 'incoming')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold transition-colors ${
            direction === 'incoming'
              ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--navy-soft)]'
          }`}
        >
          <Inbox size={16} aria-hidden="true" />
          <span>Gelen talepler</span>
          {incomingCount !== null && (
            <span
              className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold ${
                direction === 'incoming'
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-[var(--navy)]'
              }`}
            >
              {incomingCount}
            </span>
          )}
        </button>

        <button
          id="offers-tab-outgoing"
          type="button"
          role="tab"
          aria-selected={direction === 'outgoing'}
          aria-controls="offers-tabpanel"
          tabIndex={direction === 'outgoing' ? 0 : -1}
          onClick={() => selectDirection('outgoing')}
          onKeyDown={(event) => handleTabKeyDown(event, 'outgoing')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold transition-colors ${
            direction === 'outgoing'
              ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--navy-soft)]'
          }`}
        >
          <Send size={16} aria-hidden="true" />
          <span>Gönderdiğim talepler</span>
          {outgoingCount !== null && (
            <span
              className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold ${
                direction === 'outgoing'
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-[var(--navy)]'
              }`}
            >
              {outgoingCount}
            </span>
          )}
        </button>
      </div>

      {actionError && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-[var(--critical)] bg-[var(--critical-soft)] px-4 py-3 text-sm font-medium text-[var(--critical)]"
        >
          {actionError}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-5 flex items-center gap-2 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
        >
          <Check size={18} className="shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}

      <div
        id="offers-tabpanel"
        role="tabpanel"
        aria-labelledby={
          direction === 'incoming' ? 'offers-tab-incoming' : 'offers-tab-outgoing'
        }
      >
        {error ? (
          <AsyncState
            status={error.status === 0 ? 'offline' : error.status === 403 ? 'forbidden' : 'error'}
            title={
              error.status === 401
                ? 'Devam etmek için giriş yap'
                : error.status === 403 && error.code === 'PROFILE_REQUIRED'
                  ? 'Önce profilini tamamla'
                  : 'Talepler yüklenemedi'
            }
            description={error.message}
            action={
              error.status === 401 ? (
                <ButtonLink href="/giris?next=%2Fprofil%2Ftalepler">Giriş yap</ButtonLink>
              ) : error.status === 403 && error.code === 'PROFILE_REQUIRED' ? (
                <ButtonLink href="/profil/olustur?next=%2Fprofil%2Ftalepler">
                  Profili tamamla
                </ButtonLink>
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
              <Card key={row} className="grid gap-3">
                <div className="campus-skeleton h-5 w-1/3" />
                <div className="campus-skeleton h-6 w-2/3" />
                <div className="campus-skeleton h-10 w-1/2" />
              </Card>
            ))}
            <span className="sr-only">Taleplerin yükleniyor…</span>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={direction === 'incoming' ? <Inbox /> : <Send />}
            title={
              direction === 'incoming'
                ? 'Henüz gelen talebin yok'
                : 'Henüz gönderdiğin bir talep yok'
            }
            description={
              direction === 'incoming'
                ? 'Yayındaki fiziksel materyal ilanlarına bir öğrenci talip olduğunda burada listelenir.'
                : 'İhtiyacın olan ders kitabı, not veya araç gereç ilanlarına talip olduğunda buradan takip edebilirsin.'
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {direction === 'incoming' ? (
                  <>
                    <ButtonLink href="/profil/ilanlarim">İlanlarım</ButtonLink>
                    <ButtonLink href="/kesfet" variant="secondary">
                      İlanları keşfet
                    </ButtonLink>
                  </>
                ) : (
                  <>
                    <ButtonLink href="/kesfet">İlanları keşfet</ButtonLink>
                    <ButtonLink href="/profil/ilanlarim" variant="secondary">
                      İlanlarım
                    </ButtonLink>
                  </>
                )}
              </div>
            }
          />
        ) : (
          <div className="grid gap-4">
            <p className="text-sm text-[var(--muted)]">
              {direction === 'incoming'
                ? `${items.length} gelen talep listeleniyor`
                : `${items.length} gönderilen talep listeleniyor`}
            </p>

            {items.map((item) => {
              const badge = resolveOfferStatusBadge(item.status);
              const isCardBusy = busyAction?.offerId === item.id;
              const canLinkListing = item.listing.isAvailable || item.direction === 'incoming';
              const createdLabel = formatTrDate(item.createdAt);
              const counterpartyRoleLabel =
                item.direction === 'incoming' ? 'Talep eden' : 'Paylaşan';
              const handoverNote = resolveHandoverNote(item);

              return (
                <Card key={item.id} className="grid min-w-0 gap-4">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={badge.label} tone={badge.tone} />
                        <StatusBadge
                          label={categoryShortLabel(item.listing.category)}
                          tone="neutral"
                        />
                        {!item.listing.isAvailable && item.direction === 'incoming' && (
                          <StatusBadge label="Yayında değil" tone="neutral" />
                        )}
                      </div>

                      <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight text-[var(--navy)]">
                        {canLinkListing ? (
                          <Link
                            href={`/ilan/${encodeURIComponent(item.listingId)}`}
                            className="hover:underline"
                          >
                            {item.listing.title}
                          </Link>
                        ) : (
                          <span className="text-[var(--muted)]">Artık yayında değil</span>
                        )}
                      </h2>
                    </div>

                    {createdLabel && (
                      <p className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[var(--muted)]">
                        <Calendar size={14} aria-hidden="true" />
                        <span>{createdLabel}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg bg-[var(--surface)] px-3 py-2.5">
                    <AvatarBadge
                      value={item.counterparty.avatar}
                      photoUrl={item.counterparty.photoUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--muted)]">
                        {counterpartyRoleLabel}
                      </p>
                      <Link
                        href={`/profil/${encodeURIComponent(item.counterparty.userId)}`}
                        className="inline-flex min-h-[44px] items-center break-words text-sm font-bold text-[var(--navy)] hover:underline"
                      >
                        {item.counterparty.displayName}
                      </Link>
                    </div>
                  </div>

                  {handoverNote && (
                    <p className="rounded-lg border border-[var(--border)] bg-[var(--support-soft)] px-3 py-2 text-xs font-medium text-[var(--support-ink)]">
                      {handoverNote}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                    <ButtonLink
                      href={`/mesajlar/${encodeURIComponent(item.conversationId)}`}
                      variant="secondary"
                      size="sm"
                    >
                      <MessageSquare size={16} aria-hidden="true" />
                      Sohbete git
                    </ButtonLink>

                    {item.canAccept && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isCardBusy}
                        onClick={() => void runOfferAction(item.id, 'accept')}
                      >
                        <CheckCircle2 size={16} aria-hidden="true" />
                        {isCardBusy && busyAction?.action === 'accept'
                          ? 'Kabul ediliyor…'
                          : 'Kabul et'}
                      </Button>
                    )}

                    {item.canReject && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isCardBusy}
                        onClick={() => void runOfferAction(item.id, 'reject')}
                      >
                        <XCircle size={16} aria-hidden="true" />
                        {isCardBusy && busyAction?.action === 'reject'
                          ? 'Reddediliyor…'
                          : 'Reddet'}
                      </Button>
                    )}

                    {item.canWithdraw && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isCardBusy}
                        onClick={() => void runOfferAction(item.id, 'withdraw')}
                      >
                        <XCircle size={16} aria-hidden="true" />
                        {isCardBusy && busyAction?.action === 'withdraw'
                          ? 'İptal ediliyor…'
                          : 'Talebi iptal et'}
                      </Button>
                    )}

                    {item.canCancel && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isCardBusy}
                        onClick={() => void runOfferAction(item.id, 'cancel')}
                      >
                        <XCircle size={16} aria-hidden="true" />
                        {isCardBusy && busyAction?.action === 'cancel'
                          ? 'İptal ediliyor…'
                          : 'Anlaşmayı iptal et'}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}

            {nextCursor && (
              <div className="pt-4 text-center">
                <Button variant="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
                  {loadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
