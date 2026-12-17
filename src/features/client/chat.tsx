'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BookOpen,
  CheckCircle2,
  Clock,
  Flag,
  HandCoins,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  AsyncState,
  Button,
  ButtonLink,
  EmptyState,
  Input,
  PageContainer,
  StatusBadge,
} from '@/components/ui';
import type {
  ConversationDetailDTO,
  ConversationOfferDTO,
  ConversationPageDTO,
  ConversationSummaryDTO,
  MessageDTO,
  MessagePageDTO,
} from '@/features/conversations/contracts';
import {
  applyChatEvent,
  applyOptimisticMessage,
  buildUnifiedTimeline,
  markOptimisticMessageFailed,
  markOptimisticMessageRetrying,
  mergeMessages,
  mergeOffers,
  reconcileSentMessage,
  toClientMessage,
  type ChatTimelineState,
} from '@/features/events/client-state';
import type { AnyUserEventDTO } from '@/features/events/contracts';
import { useEventStream } from '@/features/events/use-event-stream';
import { ClientError, request } from './api';
import { avatarInfo } from '@/features/profiles/identity';
import { ResourceError } from './resource';

export { Notifications } from './notifications';

const OFFER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Yanıt bekliyor',
  ACCEPTED: 'Kabul edildi',
  REJECTED: 'Reddedildi',
  WITHDRAWN: 'Geri çekildi',
  SUPERSEDED: 'Güncellendi',
  CANCELED: 'Anlaşma iptal edildi',
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ConversationRow({
  conversation,
  active = false,
}: {
  conversation: ConversationSummaryDTO;
  active?: boolean;
}) {
  return (
    <Link
      href={`/mesajlar/${conversation.id}`}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 p-3.5 md:p-4 transition-colors hover:bg-[var(--surface)] ${
        active ? 'bg-[var(--navy-soft)]' : 'bg-white'
      }`}
    >
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--navy-soft)]">
        {conversation.listing.imageUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={conversation.listing.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--navy)]">
            <BookOpen size={20} aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-bold text-[var(--ink)]">
            <span aria-hidden="true">{avatarInfo(conversation.otherUser.avatar).emoji} </span>
            {conversation.otherUser.displayName}
          </p>
          {conversation.unreadCount > 0 && (
            <span
              className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-xs font-extrabold text-[var(--navy-deep)]"
              aria-label={`${conversation.unreadCount} okunmamış mesaj`}
            >
              {conversation.unreadCount}
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs font-semibold text-[var(--navy)]">
          {conversation.listing.status === 'DELETED' ? `İlan kaldırıldı · ${conversation.listing.title}` : conversation.listing.title}
        </p>
        <p className="mt-1 truncate text-xs text-[var(--muted)]">
          {conversation.lastMessage?.body ?? 'Talep ve buluşma ayrıntılarını konuşun.'}
        </p>
      </div>
    </Link>
  );
}

export function ConversationList() {
  const [items, setItems] = useState<ConversationSummaryDTO[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [notice, setNotice] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      const page = await request<ConversationPageDTO>('/api/conversations?limit=25');
      setItems(page.items);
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
      if (active) void loadConversations();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadConversations]);

  const handleEvent = useCallback(
    (event: AnyUserEventDTO) => {
      if (
        event.type === 'message.created' ||
        event.type === 'offer.created' ||
        event.type === 'offer.updated' ||
        event.type === 'listing.updated' ||
        event.type === 'conversation.read' ||
        event.type === 'conversation.cleared'
      ) {
        void loadConversations();
      }
    },
    [loadConversations],
  );

  const { connectionState, reconnectNow } = useEventStream({
    enabled: !error,
    onEvent: handleEvent,
    onReset: loadConversations,
  });

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setNotice('');
    try {
      const page = await request<ConversationPageDTO>(
        `/api/conversations?limit=25&cursor=${encodeURIComponent(nextCursor)}`,
      );
      setItems((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...page.items.filter((c) => !seen.has(c.id))];
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Sohbet listesi yüklenemedi.',
      );
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <PageContainer size="content">
      <section className="py-6 md:py-8">
        {connectionState === 'offline' && (
          <div className="campus-offline-banner mb-4 rounded-xl border border-[#ebd599]" role="status">
            <WifiOff size={18} aria-hidden="true" />
            <span>İnternet bağlantısı yok. Bağlantı dönünce sohbetler güncellenecek.</span>
          </div>
        )}

        {(connectionState === 'reconnecting' || connectionState === 'polling') && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--muted)]"
            role="status"
          >
            <span>
              {connectionState === 'polling'
                ? 'Canlı akış yeniden deneniyor · sohbetler periyodik yenileniyor.'
                : 'Canlı bağlantıya yeniden bağlanılıyor…'}
            </span>
            <Button variant="ghost" size="sm" onClick={reconnectNow}>
              <RefreshCw size={15} aria-hidden="true" />
              Yenile
            </Button>
          </div>
        )}

        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Mesajlar</h1>
        <p className="mt-1.5 mb-6 text-sm md:text-base text-[var(--muted)]">
          Materyal için tanış, kampüste ortak bir alanda buluş.
        </p>

        {notice && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            {notice}
          </p>
        )}

        {error ? (
          <ResourceError error={error} retry={loadConversations} />
        ) : loading ? (
          <AsyncState status="loading" title="Sohbetler yükleniyor…" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<MessageCircle size={24} />}
            title="Sohbetin burada başlasın."
            description="İlgilendiğin materyalin ilan sayfasından ilan sahibine ulaşabilir, talip olabilirsin."
            action={<ButtonLink href="/kesfet">İlanları keşfet</ButtonLink>}
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-white">
              {items.map((conversation) => (
                <ConversationRow key={conversation.id} conversation={conversation} />
              ))}
            </div>
            {nextCursor && (
              <div className="flex justify-center">
                <Button
                  variant="secondary"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? 'Yükleniyor…' : 'Daha fazla sohbet yükle'}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </PageContainer>
  );
}

export function Chat({ id }: { id: string }) {
  const [detail, setDetail] = useState<ConversationDetailDTO | null>(null);
  const [timelineState, setTimelineState] = useState<ChatTimelineState | null>(null);
  const [sidebarConversations, setSidebarConversations] = useState<ConversationSummaryDTO[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);

  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const router = useRouter();

  const scrollerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const userNearEndRef = useRef(true);
  const lastMarkedReadRef = useRef<string | null>(null);
  const offerCommandRef = useRef<{ key: string; signature: string } | null>(null);

  const loadSidebar = useCallback(async () => {
    try {
      const page = await request<ConversationPageDTO>('/api/conversations?limit=30');
      setSidebarConversations(page.items);
    } catch {
      // Sidebar failure should not block active conversation.
    }
  }, []);

  const loadConversation = useCallback(async () => {
    try {
      const data = await request<ConversationDetailDTO>(`/api/conversations/${id}`);
      setDetail(data);
      setOlderCursor(data.nextCursor);
      lastMarkedReadRef.current = data.lastReadMessageId;
      setTimelineState((prev) => {
        const canonicalMessages = data.messages.map((m) => toClientMessage(m, 'sent'));
        if (!prev || prev.conversationId !== data.id) {
          return {
            conversationId: data.id,
            listingId: data.listing.id,
            messages: canonicalMessages,
            offers: data.offers,
            listingStatus: data.listing.status,
            acceptedOfferId: data.listing.acceptedOfferId,
            lastEventSeq: data.latestEventSeq,
          };
        }
        const unsentLocal = prev.messages.filter((m) => m.deliveryStatus !== 'sent');
        return {
          conversationId: data.id,
          listingId: data.listing.id,
          messages: mergeMessages(prev.messages, [...canonicalMessages, ...unsentLocal]),
          offers: mergeOffers(prev.offers, data.offers),
          listingStatus: data.listing.status,
          acceptedOfferId: data.listing.acceptedOfferId,
          lastEventSeq: data.latestEventSeq,
        };
      });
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
  }, [id]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void loadConversation();
        void loadSidebar();
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadConversation, loadSidebar]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const syncHeight = () => {
      document.documentElement.style.setProperty(
        '--visual-viewport-height',
        `${viewport?.height ?? window.innerHeight}px`,
      );
    };
    syncHeight();
    viewport?.addEventListener('resize', syncHeight);
    window.addEventListener('resize', syncHeight);
    return () => {
      viewport?.removeEventListener('resize', syncHeight);
      window.removeEventListener('resize', syncHeight);
    };
  }, []);

  const handleEvent = useCallback(
    (event: AnyUserEventDTO) => {
      setTimelineState((prev) => (prev ? applyChatEvent(prev, event) : prev));
      if (event.type === 'listing.updated') {
        setDetail((prev) =>
          prev && prev.listing.id === event.payload.listingId
            ? {
                ...prev,
                listing: {
                  ...prev.listing,
                  status: event.payload.status,
                  acceptedOfferId: event.payload.acceptedOfferId,
                },
              }
            : prev,
        );
      }
      if (
        event.type === 'message.created' ||
        event.type === 'offer.created' ||
        event.type === 'offer.updated' ||
        event.type === 'listing.updated' ||
        event.type === 'conversation.read' ||
        event.type === 'conversation.cleared'
      ) {
        void loadSidebar();
      }
    },
    [loadSidebar],
  );

  const handleReset = useCallback(() => {
    void loadConversation();
    void loadSidebar();
  }, [loadConversation, loadSidebar]);

  const { connectionState, reconnectNow } = useEventStream({
    enabled: !error && detail !== null,
    initialCursor: timelineState?.lastEventSeq ?? detail?.latestEventSeq ?? '0',
    onEvent: handleEvent,
    onReset: handleReset,
  });

  const messages = useMemo(
    () => timelineState?.messages ?? [],
    [timelineState?.messages],
  );
  const offers = useMemo(
    () => timelineState?.offers ?? [],
    [timelineState?.offers],
  );

  const timeline = useMemo(
    () => buildUnifiedTimeline(messages, offers),
    [messages, offers],
  );

  useEffect(() => {
    if (userNearEndRef.current) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [timeline.length]);

  useEffect(() => {
    if (!detail) return;
    const sentFromOther = [...messages]
      .reverse()
      .find(
        (m) => m.deliveryStatus === 'sent' && m.senderId !== detail.currentUserId,
      );
    if (!sentFromOther) return;
    if (lastMarkedReadRef.current === sentFromOther.id) return;

    lastMarkedReadRef.current = sentFromOther.id;
    void request(`/api/conversations/${detail.id}/read`, {
      method: 'POST',
      body: JSON.stringify({ lastMessageId: sentFromOther.id }),
    })
      .then(() => loadSidebar())
      .catch(() => {
        if (lastMarkedReadRef.current === sentFromOther.id) {
          lastMarkedReadRef.current = null;
        }
      });
  }, [detail, loadSidebar, messages]);

  async function dispatchMessage(body: string, clientMessageId: string) {
    try {
      const saved = await request<MessageDTO>(`/api/conversations/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, clientMessageId }),
      });
      setTimelineState((prev) => (prev ? reconcileSentMessage(prev, saved) : prev));
      void loadSidebar();
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Mesaj gönderilemedi. Tekrar deneyebilirsin.';
      setTimelineState((prev) =>
        prev ? markOptimisticMessageFailed(prev, clientMessageId, errorMessage) : prev,
      );
    }
  }

  async function handleSendMessage() {
    if (!detail) return;
    const body = text.trim();
    if (!body) return;
    if (body.length > 2000) {
      setNotice('Mesaj en fazla 2000 karakter olabilir.');
      return;
    }

    setNotice('');
    setText('');
    userNearEndRef.current = true;

    const clientMessageId = crypto.randomUUID();
    setTimelineState((prev) =>
      prev
        ? applyOptimisticMessage(prev, {
            clientMessageId,
            senderId: detail.currentUserId,
            body,
          })
        : prev,
    );

    await dispatchMessage(body, clientMessageId);
  }

  async function handleRetryMessage(body: string, clientMessageId: string) {
    setNotice('');
    setTimelineState((prev) =>
      prev ? markOptimisticMessageRetrying(prev, clientMessageId) : prev,
    );
    await dispatchMessage(body, clientMessageId);
  }

  async function handleLoadOlder() {
    if (!olderCursor || loadingOlder) return;
    const box = scrollerRef.current;
    const prevHeight = box?.scrollHeight ?? 0;

    setLoadingOlder(true);
    setNotice('');
    try {
      const page = await request<MessagePageDTO>(
        `/api/conversations/${id}/messages?before=${encodeURIComponent(olderCursor)}&limit=50`,
      );
      setTimelineState((prev) =>
        prev
          ? {
              ...prev,
              messages: mergeMessages(
                prev.messages,
                page.items.map((m) => toClientMessage(m, 'sent')),
              ),
            }
          : prev,
      );
      setOlderCursor(page.nextCursor);
      requestAnimationFrame(() => {
        if (box) {
          box.scrollTop = box.scrollHeight - prevHeight;
        }
      });
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Önceki mesajlar yüklenemedi.',
      );
    } finally {
      setLoadingOlder(false);
    }
  }

  async function runOfferMutation(fn: () => Promise<ConversationOfferDTO>) {
    setActionBusy(true);
    setNotice('');
    try {
      const updated = await fn();
      setTimelineState((prev) =>
        prev
          ? {
              ...prev,
              offers: mergeOffers(prev.offers, [updated], updated.previousOfferId),
              acceptedOfferId:
                updated.status === 'ACCEPTED'
                  ? updated.id
                  : updated.status === 'CANCELED'
                    ? null
                    : prev.acceptedOfferId,
              listingStatus:
                updated.status === 'CANCELED' ? 'ACTIVE' : prev.listingStatus,
            }
          : prev,
      );
      await loadConversation();
      void loadSidebar();
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Talep işlemi tamamlanamadı.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  /** "Talip ol" (ADR-013): an interest request without an amount; repeating it returns the open one. */
  async function handleRequestBook() {
    if (!offerCommandRef.current) offerCommandRef.current = { key: crypto.randomUUID(), signature: 'request' };
    const clientOfferId = offerCommandRef.current.key;
    await runOfferMutation(async () => {
      const created = await request<ConversationOfferDTO>(`/api/conversations/${id}/offers`, {
        method: 'POST',
        body: JSON.stringify({ clientOfferId }),
      });
      offerCommandRef.current = null;
      return created;
    });
  }

  async function handleToggleBlock() {
    if (!detail) return;
    setActionBusy(true);
    setNotice('');
    const nextBlocked = !detail.blockedByMe;
    try {
      await request(`/api/blocks/${detail.otherUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({ blocked: nextBlocked }),
      });
      setNotice(
        nextBlocked
          ? 'Kullanıcı engellendi. Yeni mesaj ve talep gönderilemez.'
          : 'Kullanıcının engeli kaldırıldı.',
      );
      await loadConversation();
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Engelleme işlemi tamamlanamadı.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  /** "Sohbeti sil" (ADR-019): hides the conversation for this member only, then returns to the inbox. */
  async function handleDeleteConversation() {
    setActionBusy(true);
    setNotice('');
    try {
      await request(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      router.push('/mesajlar');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Sohbet silinemedi.');
      setActionBusy(false);
    }
  }

  async function handleSubmitReport() {
    const trimmed = reportReason.trim();
    if (trimmed.length < 10) {
      setNotice('Bildirim nedeni en az 10 karakter olmalı.');
      return;
    }
    setActionBusy(true);
    setNotice('');
    try {
      await request('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ conversationId: id, reason: trimmed }),
      });
      setReportOpen(false);
      setReportReason('');
      setNotice('Bildirimin moderasyon ekibine iletildi.');
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Bildirim gönderilemedi.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  if (error) {
    return (
      <PageContainer size="content">
        <div className="py-8">
          <ResourceError error={error} retry={loadConversation} />
        </div>
      </PageContainer>
    );
  }

  if (loading || !detail || !timelineState) {
    return (
      <PageContainer size="content">
        <div className="py-8">
          <AsyncState status="loading" title="Sohbet yükleniyor…" />
        </div>
      </PageContainer>
    );
  }

  const listingStatus = timelineState.listingStatus;
  const acceptedOfferId = timelineState.acceptedOfferId;
  const canNegotiate =
    listingStatus === 'ACTIVE' && acceptedOfferId === null && !detail.isBlocked;
  const listingDeleted = listingStatus === 'DELETED';
  const canSendMessage = !detail.isBlocked && listingStatus !== 'HIDDEN' && !listingDeleted;
  const isSeller = detail.listing.sellerId === detail.currentUserId;
  const hasOpenRequest = offers.some(
    (offer) => offer.proposerId === detail.currentUserId && (offer.status === 'PENDING' || offer.status === 'ACCEPTED'),
  );

  const statusLabel =
    connectionState === 'live'
      ? 'Canlı bağlantıda'
      : connectionState === 'polling'
        ? 'Yedek yenileme açık'
        : connectionState === 'offline'
          ? 'Çevrimdışı'
          : 'Bağlanıyor…';

  return (
    <PageContainer>
      <div
        className="campus-chat my-2 md:my-4 flex overflow-hidden rounded-xl border border-[var(--border)] bg-white"
      >
        <aside
          aria-label="Sohbet listesi"
          className="hidden lg:flex lg:w-[300px] lg:shrink-0 lg:flex-col border-r border-[var(--border)] bg-white"
        >
          <div className="border-b border-[var(--border)] px-4 py-3.5">
            <h2 className="text-base font-extrabold text-[var(--ink)]">Sohbetler</h2>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto">
            {sidebarConversations.length === 0 ? (
              <p className="p-4 text-sm text-[var(--muted)]">Henüz başka sohbet yok.</p>
            ) : (
              sidebarConversations.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === id}
                />
              ))
            )}
          </div>
        </aside>

        <section
          aria-label="Canlı sohbet"
          className="flex min-w-0 flex-1 flex-col bg-white"
        >
          <header className="shrink-0 border-b border-[var(--border)] bg-white px-3 py-3 md:px-4">
            <div className="flex items-center gap-2.5 md:gap-3">
              <ButtonLink
                href="/mesajlar"
                variant="ghost"
                size="icon"
                aria-label="Mesajlara dön"
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </ButtonLink>

              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--navy-soft)]">
                {detail.listing.imageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={detail.listing.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[var(--navy)]">
                    <BookOpen size={18} aria-hidden="true" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h1 className="truncate text-base font-extrabold text-[var(--ink)]">
                  <span role="img" aria-label={`${avatarInfo(detail.otherUser.avatar).label} avatarı`}>
                    {avatarInfo(detail.otherUser.avatar).emoji}
                  </span>{' '}
                  {detail.otherUser.displayName}
                </h1>
                {listingDeleted ? (
                  <p className="block truncate text-xs md:text-sm font-medium text-[var(--muted)]">
                    {detail.listing.title}
                  </p>
                ) : (
                  <Link
                    href={`/ilan/${detail.listing.id}`}
                    className="block truncate text-xs md:text-sm font-medium text-[var(--muted)] underline underline-offset-2 hover:text-[var(--navy)]"
                  >
                    {detail.listing.title}
                  </Link>
                )}
              </div>

              <StatusBadge status={listingStatus} label={listingDeleted ? 'İlan kaldırıldı' : undefined} />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span role="status" className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    connectionState === 'live'
                      ? 'bg-[var(--navy)]'
                      : connectionState === 'offline'
                        ? 'bg-[var(--critical)]'
                        : 'bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                {statusLabel}
              </span>

              {(connectionState === 'polling' || connectionState === 'reconnecting') && (
                <button
                  type="button"
                  onClick={reconnectNow}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--navy)] underline underline-offset-2"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  Tekrar bağlan
                </button>
              )}
            </div>
          </header>

          {connectionState === 'offline' && (
            <div className="campus-offline-banner shrink-0" role="status">
              <WifiOff size={16} aria-hidden="true" />
              <span>Çevrimdışısın. Bağlantı dönünce mesajlar otomatik yenilenecek.</span>
            </div>
          )}

          {listingDeleted && (
            <div
              className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs md:text-sm text-[var(--muted)]"
              role="status"
            >
              <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
              <span>Bu ilan sahibi tarafından kaldırıldı. Mesaj geçmişi korunur; yeni mesaj gönderilemez.</span>
            </div>
          )}

          {detail.isBlocked && (
            <div
              className="flex shrink-0 items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs md:text-sm text-red-900"
              role="status"
            >
              <ShieldAlert size={16} className="shrink-0" aria-hidden="true" />
              <span>
                {detail.blockedByMe
                  ? 'Bu kullanıcıyı engelledin. Yeni mesaj veya talep gönderilemez; geçmiş korunur.'
                  : 'Engelleme nedeniyle bu sohbete yeni mesaj veya talep gönderilemez.'}
              </span>
            </div>
          )}

          <div
            ref={scrollerRef}
            onScroll={(e) => {
              const target = e.currentTarget;
              userNearEndRef.current =
                target.scrollHeight - target.scrollTop - target.clientHeight < 120;
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white px-3 py-4 md:px-5 space-y-3.5"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {olderCursor && (
              <div className="flex justify-center pb-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                >
                  {loadingOlder ? 'Yükleniyor…' : 'Önceki mesajları yükle'}
                </Button>
              </div>
            )}

            {timeline.length === 0 && (
              <div className="mx-auto max-w-md rounded-xl bg-[var(--surface)] px-4 py-5 text-center text-sm text-[var(--muted)]">
                Merhaba de! Kişisel bilgilerini paylaşmadan kampüste kalabalık bir alanda buluşmayı planla.
              </div>
            )}

            {timeline.map((entry) => {
              if (entry.kind === 'message') {
                const msg = entry.item;
                const isMine = msg.senderId === detail.currentUserId;
                return (
                  <div
                    key={entry.key}
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[84%] rounded-2xl px-4 py-2.5 text-sm md:text-[0.9375rem] ${
                        isMine
                          ? 'rounded-br-sm bg-[var(--support-soft)] text-[var(--ink)]'
                          : 'rounded-bl-sm bg-[var(--surface)] text-[var(--ink)]'
                      } ${
                        msg.deliveryStatus === 'failed'
                          ? 'border border-red-400'
                          : ''
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{msg.body}</p>
                      <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px] text-[var(--muted)]">
                        {msg.deliveryStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} aria-hidden="true" />
                            Gönderiliyor…
                          </span>
                        )}
                        {msg.deliveryStatus === 'failed' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertCircle size={12} aria-hidden="true" />
                            Gönderilemedi
                          </span>
                        )}
                        <time dateTime={msg.createdAt}>{formatTime(msg.createdAt)}</time>
                      </div>
                      {msg.deliveryStatus === 'failed' && (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-red-200 pt-2">
                          <span className="text-xs text-red-800">
                            {msg.errorMessage ?? 'Bağlantı hatası'}
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              void handleRetryMessage(msg.body, msg.clientMessageId)
                            }
                          >
                            <RotateCcw size={13} aria-hidden="true" />
                            Tekrar dene
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              const offer = entry.item;
              const isProposer = offer.proposerId === detail.currentUserId;
              const isRecipient = offer.recipientId === detail.currentUserId;
              const canRespond = offer.status === 'PENDING' && canNegotiate;
              const canCancelAccepted =
                offer.status === 'ACCEPTED' &&
                acceptedOfferId === offer.id &&
                (listingStatus === 'ACTIVE' || listingStatus === 'RESERVED');

              return (
                <article
                  key={entry.key}
                  aria-label="Talep kartı"
                  className="mx-auto max-w-sm rounded-xl border border-[var(--navy)]/30 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                      {isProposer
                        ? 'Bu materyale talip oldun'
                        : `${detail.otherUser.displayName} ilanına talip oldu`}
                    </p>
                    <StatusBadge status={offer.status} />
                  </div>

                  {offer.amountKurus > 0 && (
                    <p className="my-2 text-sm text-[var(--muted)]">Eski dönem talebi</p>
                  )}

                  <p className="text-xs text-[var(--muted)]">
                    {OFFER_STATUS_LABELS[offer.status] ?? offer.status} ·{' '}
                    <time dateTime={offer.createdAt}>{formatTime(offer.createdAt)}</time>
                  </p>

                  {canRespond && isRecipient && (
                    <div className="mt-3.5 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={actionBusy}
                        onClick={() =>
                          void runOfferMutation(() =>
                            request<ConversationOfferDTO>(
                              `/api/offers/${offer.id}/accept`,
                              { method: 'POST' },
                            ),
                          )
                        }
                      >
                        Bu kişiye ver
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={actionBusy}
                        onClick={() =>
                          void runOfferMutation(() =>
                            request<ConversationOfferDTO>(
                              `/api/offers/${offer.id}/reject`,
                              { method: 'POST' },
                            ),
                          )
                        }
                      >
                        Reddet
                      </Button>
                    </div>
                  )}

                  {offer.status === 'PENDING' && isProposer && (
                    <div className="mt-3.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={actionBusy}
                        onClick={() =>
                          void runOfferMutation(() =>
                            request<ConversationOfferDTO>(
                              `/api/offers/${offer.id}/withdraw`,
                              { method: 'POST' },
                            ),
                          )
                        }
                      >
                        Talebi geri çek
                      </Button>
                    </div>
                  )}

                  {offer.status === 'ACCEPTED' && (
                    <div className="mt-3 space-y-2 rounded-lg bg-[var(--navy-soft)] p-3 text-xs text-[var(--navy-deep)]">
                      <p className="flex items-start gap-1.5 font-medium">
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span>
                          Anlaşma sağlandı. Kampüste buluşun; teslim, veren &quot;Teslim ettim&quot; ve alan &quot;Teslim aldım&quot; deyince tamamlanır.
                        </span>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {acceptedOfferId === offer.id && (listingStatus === 'ACTIVE' || listingStatus === 'RESERVED') && (
                          <ButtonLink
                            href={`/ilan/${detail.listing.id}`}
                            size="sm"
                            variant="navy"
                          >
                            Teslim onayına git
                          </ButtonLink>
                        )}
                        {canCancelAccepted && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={actionBusy}
                            onClick={() =>
                              void runOfferMutation(() =>
                                request<ConversationOfferDTO>(
                                  `/api/offers/${offer.id}/cancel`,
                                  { method: 'POST' },
                                ),
                              )
                            }
                          >
                            Anlaşmayı iptal et
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}

            <div ref={endRef} />
          </div>

          <footer className="campus-chat__composer shrink-0 bg-white px-3 pt-2.5 space-y-2">
            {notice && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs md:text-sm text-red-900"
              >
                {notice}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="flex items-end gap-2"
            >
              <label className="sr-only" htmlFor="campus-chat-input">
                Mesajın
              </label>
              <textarea
                id="campus-chat-input"
                placeholder={
                  canSendMessage
                    ? 'Buluşma ayrıntılarını konuş…'
                    : 'Bu sohbete yeni mesaj gönderilemiyor.'
                }
                disabled={!canSendMessage}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  const el = e.currentTarget;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
                }}
                onFocus={() => {
                  window.setTimeout(() => endRef.current?.scrollIntoView({ block: 'end' }), 250);
                }}
                maxLength={2000}
                rows={1}
                enterKeyHint="send"
                className="campus-input campus-chat__input min-w-0 flex-1 resize-none max-h-28"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
              />
              <Button
                type="submit"
                size="icon"
                aria-label="Mesajı gönder"
                disabled={!canSendMessage || !text.trim()}
                // Keep focus (and the on-screen keyboard) in the composer: a blur would close the keyboard,
                // reflow the thread mid-tap and swallow the click on phones.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
              >
                <Send size={19} aria-hidden="true" />
              </Button>
            </form>

            <div className="campus-chat__actions flex flex-wrap items-center gap-1" data-report-open={reportOpen || deleteOpen ? 'true' : 'false'}>
              {canNegotiate && !isSeller && !hasOpenRequest && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={actionBusy}
                  onClick={() => void handleRequestBook()}
                >
                  <HandCoins size={16} aria-hidden="true" />
                  Talip ol
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setReportOpen((open) => !open);
                  setDeleteOpen(false);
                  setNotice('');
                }}
              >
                <Flag size={15} aria-hidden="true" />
                Bildir
              </Button>

              <Button
                variant="ghost"
                size="sm"
                disabled={actionBusy}
                onClick={() => void handleToggleBlock()}
              >
                <Ban size={15} aria-hidden="true" />
                {detail.blockedByMe ? 'Engeli kaldır' : 'Engelle'}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                disabled={actionBusy}
                onClick={() => {
                  setDeleteOpen((open) => !open);
                  setReportOpen(false);
                  setNotice('');
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                Sohbeti sil
              </Button>
            </div>

            {deleteOpen && (
              <div
                role="group"
                aria-label="Sohbeti silme onayı"
                className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <p className="w-full text-xs md:text-sm text-[var(--muted)]">
                  Sohbet yalnızca senin için silinir. Karşı taraf kendi kopyasını görmeye devam eder. Yeni bir
                  mesaj gelirse sohbet yalnızca yeni mesajlarla yeniden görünür.
                </p>
                <Button size="sm" variant="navy" disabled={actionBusy} onClick={() => void handleDeleteConversation()}>
                  {actionBusy ? 'Siliniyor…' : 'Silmeyi onayla'}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={actionBusy} onClick={() => setDeleteOpen(false)}>
                  Vazgeç
                </Button>
              </div>
            )}

            {reportOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSubmitReport();
                }}
                className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <Input
                  name="reason"
                  label="Bildirim nedeni"
                  placeholder="En az 10 karakter ile açıkla…"
                  wrapperClassName="flex-1 min-w-[180px]"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  minLength={10}
                  maxLength={1000}
                  required
                />
                <Button type="submit" size="sm" disabled={actionBusy}>
                  Gönder
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setReportOpen(false);
                    setReportReason('');
                  }}
                >
                  Vazgeç
                </Button>
              </form>
            )}
          </footer>
        </section>
      </div>
    </PageContainer>
  );
}
