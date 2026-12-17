'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  HandHeart,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  AsyncState,
  Button,
  ButtonLink,
  EmptyState,
  PageContainer,
  StatusBadge,
  type StatusTone,
} from '@/components/ui';
import {
  applyNotificationEvent,
  type NotificationListState,
} from '@/features/events/client-state';
import type { AnyUserEventDTO } from '@/features/events/contracts';
import { useEventStream } from '@/features/events/use-event-stream';
import type {
  MarkAllNotificationsReadDTO,
  NotificationDTO,
  NotificationPageDTO,
  NotificationTypeValue,
} from '@/features/notifications/contracts';
import { ClientError, request } from './api';
import { ResourceError } from './resource';

type NotificationFilter = 'ALL' | NotificationTypeValue;

const FILTER_TABS: readonly { value: NotificationFilter; label: string }[] = [
  { value: 'ALL', label: 'Tümü' },
  { value: 'MODERATION', label: 'Moderasyon' },
  { value: 'MESSAGE', label: 'Mesajlar' },
  { value: 'OFFER', label: 'Talepler' },
  { value: 'FORUM', label: 'Forum' },
  { value: 'SYSTEM', label: 'Sistem' },
];

const TYPE_LABELS: Record<NotificationTypeValue, string> = {
  MODERATION: 'Moderasyon',
  MESSAGE: 'Mesaj',
  OFFER: 'Talep',
  FORUM: 'Forum',
  SYSTEM: 'Sistem',
};

function isNegativeModerationTitle(title: string): boolean {
  const lower = title.toLocaleLowerCase('tr-TR');
  return lower.includes('reddedildi') || lower.includes('kaldırıldı');
}

function notificationBadgeTone(notification: NotificationDTO): StatusTone {
  if (notification.type === 'MODERATION') {
    const lower = notification.title.toLocaleLowerCase('tr-TR');
    if (lower.includes('reddedildi') || lower.includes('kaldırıldı')) return 'negative';
    if (lower.includes('onaylandı')) return 'positive';
    return 'attention';
  }
  if (notification.type === 'OFFER') return 'positive';
  return 'neutral';
}

function NotificationTypeIcon({ notification }: { notification: NotificationDTO }) {
  switch (notification.type) {
    case 'MODERATION':
      return isNegativeModerationTitle(notification.title) ? (
        <ShieldAlert size={18} aria-hidden="true" className="text-[#8c2434]" />
      ) : (
        <ShieldCheck size={18} aria-hidden="true" className="text-[var(--forest)]" />
      );
    case 'MESSAGE':
      return <MessageCircle size={18} aria-hidden="true" className="text-[var(--forest)]" />;
    case 'OFFER':
      return <HandHeart size={18} aria-hidden="true" className="text-[var(--forest)]" />;
    case 'FORUM':
      return <MessageSquare size={18} aria-hidden="true" className="text-[var(--forest)]" />;
    default:
      return <Bell size={18} aria-hidden="true" className="text-[var(--muted)]" />;
  }
}

function isSafeInternalHref(href: string): boolean {
  if (!href || href !== href.trim()) return false;
  if (!href.startsWith('/') || href.startsWith('//')) return false;
  if (href.includes('\\') || /[\u0000-\u001F\u007F]/.test(href)) return false;
  return true;
}

export function Notifications() {
  const router = useRouter();
  const [listState, setListState] = useState<NotificationListState>({
    items: [],
    unreadCount: 0,
    lastEventSeq: '0',
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const page = await request<NotificationPageDTO>('/api/notifications?limit=30');
      setListState((prev) => ({
        items: page.items,
        unreadCount: page.unreadCount,
        lastEventSeq: prev.lastEventSeq,
      }));
      setNextCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ClientError
          ? err
          : new ClientError('Bağlantını kontrol et.', 0, 'NETWORK'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) void loadNotifications();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadNotifications]);

  const handleEvent = useCallback((event: AnyUserEventDTO) => {
    setListState((prev) => applyNotificationEvent(prev, event));
  }, []);

  const handleReset = useCallback(() => {
    setListState((prev) => ({ ...prev, lastEventSeq: '0' }));
    void loadNotifications();
  }, [loadNotifications]);

  const { connectionState, reconnectNow } = useEventStream({
    enabled: !error,
    initialCursor: listState.lastEventSeq,
    onEvent: handleEvent,
    onReset: handleReset,
  });

  const { items, unreadCount } = listState;

  async function handleOpenNotification(notification: NotificationDTO) {
    setNotice('');
    if (notification.readAt === null) {
      setBusyId(notification.id);
      try {
        const updated = await request<NotificationDTO>(
          `/api/notifications/${notification.id}/read`,
          { method: 'POST' },
        );
        setListState((prev) => ({
          ...prev,
          items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
          unreadCount: Math.max(0, prev.unreadCount - 1),
        }));
      } catch (err) {
        setNotice(
          err instanceof Error ? err.message : 'Bildirim okundu olarak işaretlenemedi.',
        );
        setBusyId(null);
        return;
      } finally {
        setBusyId(null);
      }
    }

    if (isSafeInternalHref(notification.href)) {
      router.push(notification.href);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setNotice('');
    try {
      const result = await request<MarkAllNotificationsReadDTO>(
        '/api/notifications/read-all',
        { method: 'POST' },
      );
      setListState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.readAt === null ? { ...item, readAt: result.readAt } : item,
        ),
        unreadCount: 0,
      }));
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Bildirimler okundu işaretlenemedi.',
      );
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setNotice('');
    try {
      const page = await request<NotificationPageDTO>(
        `/api/notifications?limit=30&cursor=${encodeURIComponent(nextCursor)}`,
      );
      setListState((prev) => {
        const seen = new Set(prev.items.map((i) => i.id));
        return {
          ...prev,
          items: [...prev.items, ...page.items.filter((i) => !seen.has(i.id))],
          unreadCount: page.unreadCount,
        };
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Daha fazla bildirim yüklenemedi.',
      );
    } finally {
      setLoadingMore(false);
    }
  }

  const visibleItems = items.filter((item) => filter === 'ALL' || item.type === filter);

  return (
    <PageContainer size="content">
      <section className="py-6 md:py-8">
        {connectionState === 'offline' && (
          <div className="campus-offline-banner mb-4 rounded-xl border border-[#ebd599]" role="status">
            <WifiOff size={18} aria-hidden="true" />
            <span>İnternet bağlantısı yok. Bağlantı dönünce bildirimler güncellenecek.</span>
          </div>
        )}

        {(connectionState === 'reconnecting' || connectionState === 'polling') && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--muted)]"
            role="status"
          >
            <span>
              {connectionState === 'polling'
                ? 'Canlı akış yeniden deneniyor · bildirimler periyodik kontrol ediliyor.'
                : 'Canlı bağlantıya yeniden bağlanılıyor…'}
            </span>
            <Button variant="ghost" size="sm" onClick={reconnectNow}>
              <RefreshCw size={15} aria-hidden="true" />
              Yenile
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              Bildirimler
            </h1>
            <p className="mt-1.5 text-sm md:text-base text-[var(--muted)]">
              Yeni mesajlar, talepler, onay durumları ve forum yanıtları, kaçırmadan.
            </p>
          </div>

          {!error && !loading && (
            <Button
              variant="secondary"
              size="sm"
              disabled={markingAll || unreadCount === 0}
              onClick={handleMarkAllRead}
            >
              <CheckCheck size={16} aria-hidden="true" />
              {markingAll ? 'İşaretleniyor…' : 'Tümünü okundu işaretle'}
            </Button>
          )}
        </div>

        {!error && (
          <div
            className="mt-5 mb-5 flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Bildirim türleri"
          >
            {FILTER_TABS.map((tab) => {
              const tabUnread = items.filter(
                (n) => n.readAt === null && (tab.value === 'ALL' || n.type === tab.value),
              ).length;
              const selected = filter === tab.value;
              return (
                <Button
                  key={tab.value}
                  role="tab"
                  aria-selected={selected}
                  variant={selected ? 'forest' : 'secondary'}
                  size="sm"
                  onClick={() => setFilter(tab.value)}
                >
                  <span>{tab.label}</span>
                  {tabUnread > 0 && (
                    <span
                      className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-extrabold ${
                        selected
                          ? 'bg-[var(--lime)] text-[var(--forest-deep)]'
                          : 'bg-[var(--forest-light)] text-[var(--forest)]'
                      }`}
                    >
                      {tabUnread}
                    </span>
                  )}
                </Button>
              );
            })}
          </div>
        )}

        {notice && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            {notice}
          </p>
        )}

        {error ? (
          <ResourceError error={error} retry={loadNotifications} />
        ) : loading ? (
          <AsyncState status="loading" title="Bildirimler yükleniyor…" />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={<Bell size={24} />}
            title="Şimdilik her şey sakin."
            description={
              filter === 'ALL'
                ? 'Yeni mesaj, talep, onay durumu ya da forum yanıtı geldiğinde burada göreceksin.'
                : 'Bu kategoride henüz bildirim yok.'
            }
            action={
              filter !== 'ALL' ? (
                <Button variant="secondary" onClick={() => setFilter('ALL')}>
                  Tüm bildirimleri göster
                </Button>
              ) : (
                <ButtonLink href="/kesfet">Kitapları keşfet</ButtonLink>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-white">
              {visibleItems.map((notification) => {
                const isUnread = notification.readAt === null;
                const isOpening = busyId === notification.id;
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      disabled={isOpening}
                      onClick={() => void handleOpenNotification(notification)}
                      className={`w-full px-4 py-4 md:px-5 text-left transition-colors hover:bg-[var(--surface)] focus-visible:outline-offset-[-3px] ${
                        isUnread ? 'bg-[#f6fae9]' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                          aria-hidden="true"
                        >
                          <NotificationTypeIcon notification={notification} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isUnread && (
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--forest)]"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-bold text-[var(--ink)] break-words">
                              {notification.title}
                            </span>
                            <StatusBadge
                              label={TYPE_LABELS[notification.type] ?? notification.type}
                              tone={notificationBadgeTone(notification)}
                            />
                            {isUnread && (
                              <span className="text-xs font-bold text-[var(--forest)]">
                                Okunmadı
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-sm text-[var(--muted)] break-words">
                            {notification.body}
                          </p>
                          <time
                            className="mt-2 block text-xs text-[var(--muted)]"
                            dateTime={notification.createdAt}
                          >
                            {new Date(notification.createdAt).toLocaleString('tr-TR', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </time>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {nextCursor && (
              <div className="flex justify-center">
                <Button
                  variant="secondary"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? 'Yükleniyor…' : 'Daha fazla bildirim yükle'}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </PageContainer>
  );
}
