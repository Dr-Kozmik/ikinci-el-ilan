'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Download,
  File,
  FileSpreadsheet,
  FileText,
  Flag,
  HandHeart,
  Heart,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  NotebookText,
  Package,
  PackageCheck,
  Presentation,
  Share2,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { Button, ButtonLink, PageContainer, StatusBadge } from '@/components/ui';
import { GuestLoginCta } from '@/components/guest-cta';
import {
  categoryLabel,
  fileKindLabel,
  formatFileSize,
  materialTypeLabel,
  type ListingCategoryValue,
  type ListingFileKindValue,
} from '@/features/listings/categories';
import type {
  ContentModerationStatusValue,
  GuestListingDetailDTO,
  ListingDetailDTO,
} from '@/features/listings/contracts';
import { avatarInfo } from '@/features/profiles/identity';
import { request } from './api';
import { ResourceError, useResource } from './resource';

type Detail = GuestListingDetailDTO &
  Partial<
    Pick<
      ListingDetailDTO,
      | 'sellerId'
      | 'isOwner'
      | 'isFavorite'
      | 'canMessage'
      | 'hasAcceptedOffer'
      | 'myRequest'
      | 'requests'
      | 'delivery'
      | 'moderationStatus'
      | 'rejectionReason'
      | 'removalReason'
      | 'submittedAt'
      | 'hasPendingEdit'
      | 'pendingEdit'
      | 'lastRejectedEditReason'
    >
  >;

const publishedDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeZone: 'Europe/Istanbul',
});

function formatPublishedDate(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return publishedDateFormatter.format(parsed);
}

function FileKindIcon({ kind }: { kind: ListingFileKindValue }) {
  switch (kind) {
    case 'PDF':
    case 'DOCX':
    case 'TXT':
      return <FileText size={22} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'XLSX':
      return <FileSpreadsheet size={22} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'PPTX':
      return <Presentation size={22} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'IMAGE':
      return <ImageIcon size={22} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    default:
      return <File size={22} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
  }
}

function CategoryEmptyIcon({ category }: { category?: ListingCategoryValue }) {
  switch (category) {
    case 'NOTES':
      return <NotebookText size={64} aria-hidden="true" />;
    case 'EQUIPMENT':
      return <Wrench size={64} aria-hidden="true" />;
    case 'OTHER':
      return <Package size={64} aria-hidden="true" />;
    case 'DIGITAL':
      return <FileText size={64} aria-hidden="true" />;
    case 'BOOK':
    default:
      return <BookOpen size={64} aria-hidden="true" />;
  }
}

function primaryListingBadge(status: string, moderationStatus?: ContentModerationStatusValue) {
  if (status === 'DELETED') return { label: 'Sahibi sildi', tone: 'negative' as const };
  if (moderationStatus === 'REMOVED' || status === 'HIDDEN') {
    return { label: 'Yayından kaldırıldı', tone: 'negative' as const };
  }
  if (moderationStatus === 'PENDING') {
    return { label: 'İnceleniyor', tone: 'attention' as const };
  }
  if (moderationStatus === 'REJECTED') {
    return { label: 'Reddedildi', tone: 'negative' as const };
  }
  if (moderationStatus === 'DRAFT' || status === 'DRAFT') {
    return { label: 'Taslak', tone: 'neutral' as const };
  }
  return null;
}

function OwnerModerationBanner({ id, detail }: { id: string; detail: Detail }) {
  const editHref = `/ilan/${encodeURIComponent(id)}/duzenle`;

  if (detail.moderationStatus === 'PENDING') {
    return (
      <section
        aria-label="İlan inceleme durumu"
        role="status"
        className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="İnceleniyor" tone="attention" />
        </div>
        <p className="mt-2 text-sm">
          İlanın yönetici incelemesinde. Onaylandıktan sonra kampüsteki diğer öğrencilere görünecek.
        </p>
      </section>
    );
  }

  if (detail.moderationStatus === 'REJECTED') {
    return (
      <section
        aria-label="İlan ret durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Reddedildi" tone="negative" />
          <span className="font-bold">İlanın reddedildi</span>
        </div>
        {detail.rejectionReason && (
          <p className="mt-2 break-words text-sm">
            <span className="font-semibold">Gerekçe:</span> {detail.rejectionReason}
          </p>
        )}
        <div className="mt-3">
          <ButtonLink href={editHref} size="sm">
            Düzenle ve tekrar gönder
          </ButtonLink>
        </div>
      </section>
    );
  }

  if (detail.moderationStatus === 'REMOVED' || detail.status === 'HIDDEN') {
    return (
      <section
        aria-label="İlan kaldırma durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Yayından kaldırıldı" tone="negative" />
          <span className="font-bold">Bu ilan yayından kaldırıldı</span>
        </div>
        {detail.removalReason && (
          <p className="mt-2 break-words text-sm">
            <span className="font-semibold">Gerekçe:</span> {detail.removalReason}
          </p>
        )}
      </section>
    );
  }

  if (detail.moderationStatus === 'APPROVED' && detail.hasPendingEdit) {
    return (
      <section
        aria-label="Bekleyen düzenleme durumu"
        role="status"
        className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Bekleyen düzenleme var" tone="attention" />
        </div>
        <p className="mt-2 text-sm">
          Düzenlemen yönetici onayı bekliyor. Onaylanana kadar ilanın mevcut haliyle yayında kalır.
        </p>
        {detail.pendingEdit && (
          <div className="mt-3 rounded-lg border border-amber-200/80 bg-white/80 p-3 text-sm text-[var(--ink)]">
            <p className="font-semibold text-[var(--navy)]">Önerilen düzenleme özeti</p>
            <p className="mt-1 break-words font-bold">{detail.pendingEdit.title}</p>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[var(--muted)]">
              {detail.pendingEdit.description}
            </p>
          </div>
        )}
        <div className="mt-3">
          <ButtonLink href={editHref} variant="secondary" size="sm">
            Düzenlemeyi gör / güncelle
          </ButtonLink>
        </div>
      </section>
    );
  }

  if (detail.moderationStatus === 'APPROVED' && !detail.hasPendingEdit && detail.lastRejectedEditReason) {
    return (
      <section
        aria-label="Reddedilen düzenleme durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Son düzenlemen reddedildi" tone="negative" />
        </div>
        <p className="mt-2 break-words text-sm">
          <span className="font-semibold">Gerekçe:</span> {detail.lastRejectedEditReason}
        </p>
        <p className="mt-1 text-sm">İlanın önceki haliyle yayında kalmaya devam ediyor.</p>
        <div className="mt-3">
          <ButtonLink href={editHref} variant="secondary" size="sm">
            Düzenle ve tekrar gönder
          </ButtonLink>
        </div>
      </section>
    );
  }

  return null;
}

function Avatar({ value, size = 'md' }: { value?: string; size?: 'sm' | 'md' }) {
  const a = avatarInfo(value);
  return (
    <span
      role="img"
      aria-label={`${a.label} avatarı`}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--navy-soft)] ${
        size === 'sm' ? 'h-9 w-9 text-lg' : 'h-12 w-12 text-2xl'
      }`}
    >
      {a.emoji}
    </span>
  );
}

export function ListingDetail({
  id,
  viewerKind = 'member',
}: {
  id: string;
  viewerKind?: 'member' | 'guest';
}) {
  const guest = viewerKind === 'guest';
  const { data: d, error, loading, refresh } = useResource<Detail>(`/api/listings/${encodeURIComponent(id)}`);
  const router = useRouter();
  const [selected, setSelected] = useState(0);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(false);
  const [reportDone, setReportDone] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setNotice('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function requestMaterial() {
    if (!d) return;
    setBusy(true);
    setNotice('');
    try {
      const c = await request<{ id: string }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ listingId: id }),
      });
      await request(`/api/conversations/${encodeURIComponent(c.id)}/offers`, {
        method: 'POST',
        body: JSON.stringify({ clientOfferId: crypto.randomUUID() }),
      });
      await refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Talep gönderilemedi.');
    } finally {
      setBusy(false);
    }
  }

  function stateAction(next: 'RESERVE' | 'REOPEN' | 'ARCHIVE') {
    return action(() =>
      request(`/api/listings/${encodeURIComponent(id)}/state`, {
        method: 'POST',
        body: JSON.stringify({ action: next }),
      }),
    );
  }

  /** Owner deletion (ADR-019); the server decides between deleting and keeping a hidden history row. */
  async function deleteOwnListing() {
    setBusy(true);
    setNotice('');
    try {
      await request(`/api/listings/${encodeURIComponent(id)}`, { method: 'DELETE' });
      router.push('/profil/ilanlarim');
    } catch (e) {
      setConfirmDelete(false);
      setNotice(e instanceof Error ? e.message : 'İlan silinemedi.');
      setBusy(false);
    }
  }

  async function chat() {
    setBusy(true);
    setNotice('');
    try {
      const c = await request<{ id: string }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ listingId: id }),
      });
      router.push(`/mesajlar/${encodeURIComponent(c.id)}`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Sohbet açılamadı.');
      setBusy(false);
    }
  }

  async function shareListing() {
    if (!d) return;
    const url = window.location.href;
    setShareStatus('');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: d.title || 'Kampüs360 İlanı', url });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareStatus('Bağlantı kopyalandı.');
        return;
      }
    } catch {
      // Fallback if clipboard API is unavailable
    }
    setShareStatus(`Bağlantı: ${url}`);
  }

  const isDigital = d?.materialType === 'DIGITAL';
  const moderationBadge = d ? primaryListingBadge(d.status, d.moderationStatus) : null;
  const publishedDate = formatPublishedDate(d?.publishedAt);
  const files = d?.files ?? [];
  const uniqueFileKinds = isDigital ? Array.from(new Set(files.map((file) => file.fileKind))) : [];
  const downloadableFiles = files.filter((file) => file.revisionState !== 'PROPOSED_DELETE');

  return (
    <PageContainer>
      <div className="py-7 md:py-10">
        <ButtonLink variant="ghost" href="/kesfet">
          <ArrowLeft size={18} aria-hidden="true" />
          Keşfet’e dön
        </ButtonLink>

        {error ? (
          <ResourceError error={error} retry={refresh} />
        ) : loading || !d ? (
          <div role="status" className="mt-6 h-96 animate-pulse rounded-xl bg-[var(--surface)]">
            <span className="sr-only">İlan yükleniyor</span>
          </div>
        ) : (
          <>
            {!guest && d.isOwner && <OwnerModerationBanner id={id} detail={d} />}

            <div className="mt-6 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
              <div className="min-w-0">
                {isDigital ? (
                  <section
                    id="listing-files"
                    aria-labelledby="listing-files-title"
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {moderationBadge ? (
                          <StatusBadge label={moderationBadge.label} tone={moderationBadge.tone} />
                        ) : (
                          <StatusBadge status={d.status} />
                        )}
                        <StatusBadge label="Dijital kaynak" tone="neutral" />
                      </div>
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        {files.length} dosya
                      </span>
                    </div>

                    <h2 id="listing-files-title" className="mt-4 text-lg font-extrabold tracking-tight">
                      Paylaşılan dosyalar
                    </h2>

                    {files.length === 0 ? (
                      <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center text-[var(--muted)]">
                        <FileText size={40} aria-hidden="true" />
                        <p className="text-sm">Henüz dosya eklenmedi.</p>
                      </div>
                    ) : (
                      <ul className="mt-4 space-y-3">
                        {files.map((file) => {
                          const isProposedDelete = file.revisionState === 'PROPOSED_DELETE';
                          return (
                            <li
                              key={file.id}
                              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-white p-4 ${
                                isProposedDelete ? 'opacity-60' : ''
                              }`}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-3">
                                <div className="mt-0.5 rounded-lg bg-[var(--navy-soft)] p-2">
                                  <FileKindIcon kind={file.fileKind} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="break-all text-sm font-bold text-[var(--ink)]">
                                    {file.originalName}
                                  </p>
                                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                                    {fileKindLabel(file.fileKind)} · {formatFileSize(file.sizeBytes)}
                                  </p>
                                  {!guest && d.isOwner && file.revisionState === 'PROPOSED' && (
                                    <div className="mt-2">
                                      <StatusBadge label="Yeni · onay bekliyor" tone="attention" />
                                    </div>
                                  )}
                                  {!guest && d.isOwner && file.revisionState === 'PROPOSED_DELETE' && (
                                    <div className="mt-2">
                                      <StatusBadge label="Kaldırılacak · onay bekliyor" tone="negative" />
                                    </div>
                                  )}
                                </div>
                              </div>

                              {!guest && !isProposedDelete && (
                                <a
                                  href={file.downloadUrl}
                                  download={file.originalName}
                                  className="campus-button campus-button--primary campus-button--sm shrink-0"
                                >
                                  <Download size={16} aria-hidden="true" />
                                  Dosyayı indir
                                </a>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {guest && files.length > 0 && (
                      <GuestLoginCta next={`/ilan/${encodeURIComponent(id)}`} className="mt-4">
                        Dosyaları indirmek için kampüs e-postanla giriş yap.
                      </GuestLoginCta>
                    )}

                    {d.images.length > 0 && (
                      <div className="mt-5 border-t border-[var(--border)] pt-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                          Ek görseller
                        </p>
                        <div className="flex gap-3 overflow-auto">
                          {d.images.map((image, idx) => (
                            <div
                              key={image.id}
                              className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-white"
                            >
                              {/* The browser requests private image URLs with the viewer's session. */}
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={image.imageUrl}
                                alt={`${d.title || 'İlan'} görseli ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                ) : (
                  <>
                    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[var(--surface)]">
                      {(() => {
                        const currentImage = d.images[selected] ?? d.images[0];
                        return (
                          <>
                            {currentImage ? (
                              // The browser requests private image URLs with the viewer's session.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={currentImage.imageUrl}
                                alt={d.title || 'İlan fotoğrafı'}
                                className={`h-full w-full object-cover ${
                                  currentImage.revisionState === 'PROPOSED_DELETE' ? 'opacity-50' : ''
                                }`}
                              />
                            ) : (
                              <div className="flex h-full flex-col items-center justify-center gap-4 text-[var(--muted)]">
                                <CategoryEmptyIcon category={d.category} />
                                <span>Henüz fotoğraf eklenmedi</span>
                              </div>
                            )}
                            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                              {moderationBadge ? (
                                <StatusBadge label={moderationBadge.label} tone={moderationBadge.tone} />
                              ) : (
                                <StatusBadge status={d.status} />
                              )}
                              {!guest && d.isOwner && currentImage?.revisionState === 'PROPOSED' ? (
                                <StatusBadge label="Düzenleme fotoğrafı · onay bekliyor" tone="attention" />
                              ) : !guest && d.isOwner && currentImage?.revisionState === 'PROPOSED_DELETE' ? (
                                <StatusBadge label="Kaldırılacak · onay bekliyor" tone="negative" />
                              ) : (
                                <>
                                  {currentImage?.moderationStatus === 'PENDING' && (
                                    <StatusBadge label="Fotoğraf onay bekliyor" tone="attention" />
                                  )}
                                  {currentImage?.moderationStatus === 'REJECTED' && (
                                    <StatusBadge label="Fotoğraf reddedildi" tone="negative" />
                                  )}
                                </>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    {d.images.length > 1 && (
                      <div className="mt-3 flex gap-3 overflow-auto">
                        {d.images.map((image, n) => (
                          <button
                            key={image.id}
                            type="button"
                            onClick={() => setSelected(n)}
                            aria-label={`${n + 1}. fotoğrafı göster`}
                            aria-pressed={selected === n}
                            className={`h-20 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${
                              selected === n ? 'border-[var(--navy)]' : 'border-transparent'
                            }`}
                          >
                            {/* The browser requests private image URLs with the viewer's session. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={image.imageUrl} alt="" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--navy)]">
                  {categoryLabel(d.category)}
                  {d.courseName ? ` / ${d.courseName}` : ''}
                </p>

                <h1 className="mt-2 break-words text-3xl font-extrabold leading-tight tracking-tight md:text-4xl">
                  {d.title || 'İsimsiz taslak'}
                </h1>

                {publishedDate && (
                  <p className="mt-2 text-sm text-[var(--muted)]">Yayın tarihi: {publishedDate}</p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)]">
                    {materialTypeLabel(d.materialType)}
                  </span>
                  {!isDigital && d.condition && <StatusBadge status={d.condition} />}
                  {d.departmentName && (
                    <span className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm text-[var(--ink)]">
                      {d.departmentName}
                    </span>
                  )}
                  {isDigital &&
                    uniqueFileKinds.map((kind) => (
                      <span
                        key={kind}
                        className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm text-[var(--ink)]"
                      >
                        {fileKindLabel(kind)}
                      </span>
                    ))}
                </div>

                <div className="my-6 border-y border-gray-200 py-5">
                  {!guest && d.sellerId ? (
                    <Link
                      href={`/profil/${encodeURIComponent(d.sellerId)}`}
                      className="inline-flex min-h-[44px] items-center gap-3 font-bold hover:underline"
                    >
                      <Avatar value={d.sellerAvatar} />
                      <span>{d.sellerName ?? 'Kampüs üyesi'}</span>
                    </Link>
                  ) : (
                    <p className="flex items-center gap-3 font-bold">
                      <Avatar value={d.sellerAvatar} />
                      <span>{d.sellerName ?? 'Kampüs üyesi'}</span>
                    </p>
                  )}
                  <p className="mt-2 flex items-center gap-2 text-sm text-[var(--navy)]">
                    <ShieldCheck size={18} aria-hidden="true" className="shrink-0" />
                    Kampüs e-postası doğrulandı
                  </p>
                  <p className="mt-1.5 text-xs text-[var(--muted)]">
                    E-posta doğrulaması aktif öğrencilik garantisi değildir.
                  </p>
                </div>

                <div className="space-y-3">
                  {guest ? (
                    <>
                      <GuestLoginCta next={`/ilan/${encodeURIComponent(id)}`} className="w-full">
                        {isDigital
                          ? 'Dosyaları indirmek, mesaj göndermek veya kaydetmek için giriş yap.'
                          : 'Talip olmak, mesaj göndermek veya kaydetmek için giriş yap.'}
                      </GuestLoginCta>
                      <div className="flex flex-wrap gap-3">
                        <Button variant="ghost" onClick={() => void shareListing()}>
                          <Share2 size={18} aria-hidden="true" />
                          Bağlantıyı paylaş
                        </Button>
                      </div>
                    </>
                  ) : d.isOwner ? (
                    <div className="flex flex-wrap gap-3">
                      {['DRAFT', 'ACTIVE'].includes(d.status) && d.moderationStatus !== 'REMOVED' && (
                        <ButtonLink href={`/ilan/${encodeURIComponent(id)}/duzenle`}>
                          {d.moderationStatus === 'REJECTED' ? 'Düzenle ve tekrar gönder' : 'İlanı düzenle'}
                        </ButtonLink>
                      )}
                      {!isDigital &&
                        d.moderationStatus === 'APPROVED' &&
                        d.status === 'ACTIVE' &&
                        d.hasAcceptedOffer && (
                          <Button disabled={busy} onClick={() => void stateAction('RESERVE')}>
                            Materyali ayır
                          </Button>
                        )}
                      {!isDigital &&
                        d.moderationStatus === 'APPROVED' &&
                        (d.status === 'RESERVED' || (d.status === 'ACTIVE' && d.hasAcceptedOffer)) && (
                          <Button variant="secondary" disabled={busy} onClick={() => void stateAction('REOPEN')}>
                            Anlaşmayı iptal et / yeniden aç
                          </Button>
                        )}
                      {d.moderationStatus === 'APPROVED' &&
                        d.status === 'ACTIVE' &&
                        (isDigital || !d.hasAcceptedOffer) && (
                          <Button variant="ghost" disabled={busy} onClick={() => void stateAction('ARCHIVE')}>
                            Arşivle
                          </Button>
                        )}
                      <Button variant="ghost" onClick={() => void shareListing()}>
                        <Share2 size={18} aria-hidden="true" />
                        Bağlantıyı paylaş
                      </Button>
                      {!confirmDelete && (
                        <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
                          <Trash2 size={18} aria-hidden="true" />
                          İlanı sil
                        </Button>
                      )}
                      {confirmDelete && (
                        <div role="group" aria-label="İlanı silme onayı" className="grid w-full gap-2">
                          <p className="text-xs text-[var(--muted)]">
                            Bu işlem geri alınamaz. İlan kampüsten kaldırılır, bekleyen talepler kapanır, fotoğraf ve
                            dosyalar silinir. Talip olanlarla yaptığın mesajlar sohbetlerde kalır.
                          </p>
                          <div className="flex flex-wrap gap-3">
                            <Button variant="navy" disabled={busy} onClick={() => void deleteOwnListing()}>
                              {busy ? 'Siliniyor…' : 'Silmeyi onayla'}
                            </Button>
                            <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                              Vazgeç
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : isDigital ? (
                    <div className="flex flex-wrap gap-3">
                      {downloadableFiles.length === 1 ? (
                        <a
                          href={downloadableFiles[0].downloadUrl}
                          download={downloadableFiles[0].originalName}
                          className="campus-button campus-button--primary"
                        >
                          <Download size={19} aria-hidden="true" />
                          Dosyayı indir
                        </a>
                      ) : downloadableFiles.length > 1 ? (
                        <a href="#listing-files" className="campus-button campus-button--primary">
                          <Download size={19} aria-hidden="true" />
                          Dosyaları gör ({downloadableFiles.length})
                        </a>
                      ) : null}
                      <Button variant="secondary" disabled={busy || !d.canMessage} onClick={() => void chat()}>
                        <MessageCircle size={19} aria-hidden="true" />
                        Mesaj gönder
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void action(() =>
                            request(`/api/favorites/${encodeURIComponent(id)}`, {
                              method: 'PUT',
                              body: JSON.stringify({ favorite: !d.isFavorite }),
                            }),
                          )
                        }
                      >
                        <Heart size={19} aria-hidden="true" fill={d.isFavorite ? 'currentColor' : 'none'} />
                        {d.isFavorite ? 'Kaydedildi' : 'Kaydet'}
                      </Button>
                      <Button variant="ghost" onClick={() => void shareListing()}>
                        <Share2 size={18} aria-hidden="true" />
                        Bağlantıyı paylaş
                      </Button>
                    </div>
                  ) : d.myRequest ? (
                    <div className="w-full space-y-3">
                      <p role="status" className="rounded-lg bg-[var(--support-soft)] p-3 font-semibold text-[var(--support-ink)]">
                        {d.myRequest.status === 'ACCEPTED'
                          ? 'Talebin kabul edildi. Materyal sana teslim edilecek.'
                          : 'Talip oldun. Paylaşan kişinin seçmesini bekliyorsun.'}
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <ButtonLink
                          href={`/mesajlar/${encodeURIComponent(d.myRequest.conversationId)}`}
                          variant="secondary"
                        >
                          <MessageCircle size={19} aria-hidden="true" />
                          Sohbete git
                        </ButtonLink>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            void action(() =>
                              request(`/api/favorites/${encodeURIComponent(id)}`, {
                                method: 'PUT',
                                body: JSON.stringify({ favorite: !d.isFavorite }),
                              }),
                            )
                          }
                        >
                          <Heart size={19} aria-hidden="true" fill={d.isFavorite ? 'currentColor' : 'none'} />
                          {d.isFavorite ? 'Kaydedildi' : 'Kaydet'}
                        </Button>
                        <Button variant="ghost" onClick={() => void shareListing()}>
                          <Share2 size={18} aria-hidden="true" />
                          Bağlantıyı paylaş
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <Button disabled={busy || !d.canMessage} onClick={() => void requestMaterial()}>
                        <HandHeart size={19} aria-hidden="true" />
                        Talip ol
                      </Button>
                      <Button variant="secondary" disabled={busy || !d.canMessage} onClick={() => void chat()}>
                        <MessageCircle size={19} aria-hidden="true" />
                        Mesaj gönder
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void action(() =>
                            request(`/api/favorites/${encodeURIComponent(id)}`, {
                              method: 'PUT',
                              body: JSON.stringify({ favorite: !d.isFavorite }),
                            }),
                          )
                        }
                      >
                        <Heart size={19} aria-hidden="true" fill={d.isFavorite ? 'currentColor' : 'none'} />
                        {d.isFavorite ? 'Kaydedildi' : 'Kaydet'}
                      </Button>
                      <Button variant="ghost" onClick={() => void shareListing()}>
                        <Share2 size={18} aria-hidden="true" />
                        Bağlantıyı paylaş
                      </Button>
                    </div>
                  )}

                  {shareStatus && (
                    <p role="status" className="text-sm font-semibold text-[var(--navy)]">
                      {shareStatus}
                    </p>
                  )}
                </div>

                {!guest && !isDigital && d.delivery && (
                  <section aria-labelledby="delivery-title" className="mt-6 rounded-xl border border-gray-200 p-4">
                    <h2 id="delivery-title" className="flex items-center gap-2 font-bold">
                      <PackageCheck size={20} aria-hidden="true" />
                      Teslim onayı
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {d.delivery.role === 'GIVER'
                        ? `Materyali ${d.delivery.otherName} alacak.`
                        : `Materyali ${d.delivery.otherName} verecek.`}{' '}
                      Teslim, iki taraf da onaylayınca tamamlanır.
                    </p>
                    <ul className="mt-3 space-y-2 text-sm">
                      <li className="flex items-center gap-2">
                        <Check
                          size={16}
                          className={d.delivery.deliveredAt ? 'text-[var(--navy)]' : 'text-gray-300'}
                          aria-hidden="true"
                        />
                        Veren: {d.delivery.deliveredAt ? 'teslim ettim dedi' : 'onay bekleniyor'}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          size={16}
                          className={d.delivery.receivedAt ? 'text-[var(--navy)]' : 'text-gray-300'}
                          aria-hidden="true"
                        />
                        Alan: {d.delivery.receivedAt ? 'teslim aldım dedi' : 'onay bekleniyor'}
                      </li>
                    </ul>
                    {d.status !== 'SOLD' &&
                      (d.delivery.role === 'GIVER' ? !d.delivery.deliveredAt : !d.delivery.receivedAt) && (
                        <Button
                          className="mt-3"
                          disabled={busy}
                          onClick={() =>
                            void action(() =>
                              request(`/api/listings/${encodeURIComponent(id)}/delivery`, {
                                method: 'POST',
                                body: JSON.stringify({
                                  action: d.delivery?.role === 'GIVER' ? 'DELIVERED' : 'RECEIVED',
                                }),
                              }),
                            )
                          }
                        >
                          {d.delivery.role === 'GIVER' ? 'Teslim ettim' : 'Teslim aldım'}
                        </Button>
                      )}
                    {d.status === 'SOLD' && (
                      <p className="mt-3 rounded-lg bg-[var(--support-soft)] p-3 font-semibold text-[var(--support-ink)]">
                        Teslim tamamlandı.
                      </p>
                    )}
                  </section>
                )}

                {!guest && !isDigital && d.isOwner && (d.requests?.length ?? 0) > 0 && (
                  <section aria-labelledby="requests-title" className="mt-6">
                    <h2 id="requests-title" className="font-bold">
                      Talip olanlar ({d.requests?.length})
                    </h2>
                    <ul className="mt-3 space-y-2">
                      {d.requests?.map((r) => (
                        <li
                          key={r.offerId}
                          className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface)] p-3"
                        >
                          <Avatar value={r.requesterAvatar} size="sm" />
                          <span className="font-semibold">{r.requesterName}</span>
                          <StatusBadge status={r.status} />
                          <span className="ml-auto flex flex-wrap gap-2">
                            {r.status === 'PENDING' && d.status === 'ACTIVE' && !d.hasAcceptedOffer && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void action(() =>
                                      request(`/api/offers/${encodeURIComponent(r.offerId)}/accept`, {
                                        method: 'POST',
                                      }),
                                    )
                                  }
                                >
                                  Bu kişiye ver
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void action(() =>
                                      request(`/api/offers/${encodeURIComponent(r.offerId)}/reject`, {
                                        method: 'POST',
                                      }),
                                    )
                                  }
                                >
                                  Reddet
                                </Button>
                              </>
                            )}
                            <ButtonLink
                              size="sm"
                              variant="ghost"
                              href={`/mesajlar/${encodeURIComponent(r.conversationId)}`}
                            >
                              Mesajlar
                            </ButtonLink>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {notice && (
                  <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">
                    {notice}
                  </p>
                )}

                {!isDigital && (
                  <p className="mt-6 flex gap-2 text-sm text-[var(--muted)]">
                    <MapPin size={18} aria-hidden="true" className="shrink-0" />
                    Kampüste kalabalık, kamusal bir yerde buluşun.
                  </p>
                )}
              </div>
            </div>

            <section className="mt-10 max-w-3xl">
              <h2 className="text-xl font-bold">Açıklama</h2>
              <p className="mt-4 whitespace-pre-wrap leading-7 text-[var(--muted)]">
                {d.description || 'Taslağın açıklaması henüz eklenmemiş.'}
              </p>
            </section>

            {!guest && !d.isOwner && (
              <section className="mt-8">
                <Button
                  variant="ghost"
                  aria-expanded={report}
                  aria-controls="listing-report-form"
                  onClick={() => {
                    setReportDone('');
                    setReport(!report);
                  }}
                >
                  <Flag size={16} aria-hidden="true" />
                  İlanı bildir
                </Button>
                {report && (
                  <form
                    id="listing-report-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void action(async () => {
                        await request('/api/reports', {
                          method: 'POST',
                          body: JSON.stringify({ listingId: id, reason: f.get('reason') }),
                        });
                        setReport(false);
                        setReportDone('Bildirimin moderasyon ekibine iletildi.');
                      });
                    }}
                    className="mt-3 max-w-xl space-y-3"
                  >
                    <label className="block font-semibold">
                      Bildirim nedeni
                      <textarea
                        autoFocus
                        required
                        minLength={10}
                        maxLength={1000}
                        name="reason"
                        className="campus-input mt-2 w-full"
                      />
                    </label>
                    <Button type="submit" disabled={busy}>
                      Bildirimi gönder
                    </Button>
                  </form>
                )}
                {reportDone && (
                  <p
                    role="status"
                    className="mt-3 max-w-xl rounded-lg bg-[var(--support-soft)] p-3 font-semibold text-[var(--support-ink)]"
                  >
                    {reportDone}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
