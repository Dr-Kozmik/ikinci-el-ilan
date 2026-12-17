'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Send,
  Trash2,
} from 'lucide-react';
import { Button, ButtonLink, Input, PageContainer, StatusBadge } from '@/components/ui';
import {
  maxListingImageBytes,
  maxListingImages,
  type ListingDetailDTO,
  type ListingImageDTO,
  type ListingMetadataDTO,
} from '@/features/listings/contracts';
import { ClientError, request } from './api';
import { ResourceError } from './resource';

type ConfirmationState = {
  kind: 'INITIAL' | 'EDIT';
  listingId: string;
};

type FormCondition = 'LIKE_NEW' | 'GOOD' | 'FAIR';
type FormPriceMode = 'FREE' | 'SWAP';

const REVIEW_BADGE = {
  PENDING: { label: 'Onay bekliyor', tone: 'neutral' },
  APPROVED: { label: 'Onaylandı', tone: 'positive' },
  REJECTED: { label: 'Reddedildi', tone: 'negative' },
} as const;

function imageBadge(image: ListingImageDTO) {
  if (image.revisionState === 'PROPOSED') {
    return { label: 'Yeni (onay bekliyor)', tone: 'attention' as const };
  }
  if (image.revisionState === 'PROPOSED_DELETE') {
    return { label: 'Kaldırılacak (onay bekliyor)', tone: 'negative' as const };
  }
  if (image.moderationStatus) {
    return REVIEW_BADGE[image.moderationStatus];
  }
  return null;
}

export function ListingEditor({ id: initialId }: { id?: string }) {
  const [listing, setListing] = useState<ListingDetailDTO | null>(null);
  const [meta, setMeta] = useState<ListingMetadataDTO | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<FormCondition>('GOOD');
  const [priceMode, setPriceMode] = useState<FormPriceMode>('FREE');
  const [courseId, setCourseId] = useState('');
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState<ClientError | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [initializing, setInitializing] = useState(true);

  function syncFormFromListing(detail: ListingDetailDTO) {
    const source =
      detail.moderationStatus === 'APPROVED' && detail.hasPendingEdit && detail.pendingEdit
        ? detail.pendingEdit
        : detail;
    setTitle(source.title ?? '');
    setDescription(source.description ?? '');
    setCondition(source.condition ?? 'GOOD');
    setPriceMode(source.priceMode === 'SWAP' ? 'SWAP' : 'FREE');
    setCourseId(source.courseId ?? '');
  }

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const metadata = await request<ListingMetadataDTO>('/api/metadata');
        if (alive) setMeta(metadata);
        if (initialId) {
          const detail = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(initialId)}`);
          if (!detail.isOwner) {
            throw new ClientError('Bu ilanı yalnızca sahibi düzenleyebilir.', 403, 'FORBIDDEN');
          }
          if (alive) {
            setListing(detail);
            syncFormFromListing(detail);
          }
        }
      } catch (e) {
        if (alive) {
          setFatal(e instanceof ClientError ? e : new ClientError('Bağlantı kurulamadı.', 0, 'NETWORK'));
        }
      } finally {
        if (alive) setInitializing(false);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [initialId]);

  const moderationStatus = listing?.moderationStatus;
  const isRemoved = moderationStatus === 'REMOVED' || listing?.status === 'HIDDEN';
  const isEditableStatus = !listing || listing.status === 'DRAFT' || listing.status === 'ACTIVE';
  const isEditable = !isRemoved && isEditableStatus;
  const isApproved = moderationStatus === 'APPROVED';
  const isPending = moderationStatus === 'PENDING';
  const isRejected = moderationStatus === 'REJECTED';
  const isDraft = !listing || moderationStatus === 'DRAFT';

  const activeImageCount = listing
    ? listing.images.filter((image) => image.revisionState !== 'PROPOSED_DELETE').length
    : 0;

  async function ensureDraft(): Promise<ListingDetailDTO> {
    if (listing) return listing;
    const created = await request<ListingDetailDTO>('/api/listings', { method: 'POST', body: '{}' });
    setListing(created);
    window.history.replaceState(null, '', `/ilan/${created.id}/duzenle`);
    return created;
  }

  async function upload(files: File[]) {
    if (!files.length || busy || !isEditable) return;
    if (files.length + activeImageCount > maxListingImages) {
      setError('İlana toplam en fazla 6 fotoğraf ekleyebilirsin. Daha az fotoğraf seç.');
      return;
    }
    if (files.some((file) => file.size > maxListingImageBytes)) {
      setError('Her fotoğraf en fazla 8 MB olabilir.');
      return;
    }

    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);
    let current: ListingDetailDTO | null = null;
    let uploaded = 0;

    try {
      current = await ensureDraft();
      for (const file of files) {
        const formData = new FormData();
        formData.set('file', file);
        await request(`/api/listings/${encodeURIComponent(current.id)}/images`, {
          method: 'POST',
          body: formData,
        });
        uploaded++;
        setSaved(`${uploaded} / ${files.length} fotoğraf kaydedildi.`);
      }
      setSaved(
        current.moderationStatus === 'APPROVED'
          ? `${uploaded} fotoğraf düzenleme önerisine eklendi. Yönetici onayından sonra yayına yansır.`
          : `${uploaded} fotoğraf kaydedildi. Fotoğraflar onaydan sonra görünür.`,
      );
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'Fotoğraf yüklenemedi.'} ${uploaded} fotoğraf kaydedildi; taslağın korundu. Kalan fotoğrafları yeniden seçebilirsin.`,
      );
    } finally {
      if (current) {
        try {
          const refreshed = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(current.id)}`);
          setListing(refreshed);
        } catch {
          setError('Fotoğraflar kaydedildi fakat önizleme yenilenemedi. Sayfayı yenile.');
        }
      }
      setBusy(false);
    }
  }

  async function removeImage(imageId: string) {
    if (!listing || busy || !isEditable) return;
    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);
    try {
      await request(`/api/listings/${encodeURIComponent(listing.id)}/images/${encodeURIComponent(imageId)}`, {
        method: 'DELETE',
      });
      const refreshed = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(listing.id)}`);
      setListing(refreshed);
      const markedForDelete = refreshed.images.some(
        (image) => image.id === imageId && image.revisionState === 'PROPOSED_DELETE',
      );
      if (markedForDelete) {
        setSaved('Fotoğraf kaldırma isteği düzenleme önerisine eklendi. Yönetici onayından sonra kaldırılır.');
      } else {
        setSaved('Fotoğraf kaldırıldı.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fotoğraf silinemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function saveListing(submitForReview: boolean) {
    if (busy || !isEditable) return;
    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);

    try {
      const current = await ensureDraft();
      const payload = {
        title,
        description,
        condition,
        priceMode,
        courseId: courseId || null,
      };

      const patched = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (current.moderationStatus === 'APPROVED') {
        setListing(patched);
        syncFormFromListing(patched);
        if (patched.hasPendingEdit || patched.pendingEdit) {
          setConfirmation({ kind: 'EDIT', listingId: patched.id });
        } else {
          setSaved('Değişikliklerin kaydedildi.');
        }
        return;
      }

      if (current.moderationStatus === 'PENDING') {
        setListing(patched);
        syncFormFromListing(patched);
        setSaved('Değişikliklerin kaydedildi ve mevcut inceleme kaydın güncellendi.');
        return;
      }

      if (submitForReview) {
        const submitted = await request<ListingDetailDTO>(
          `/api/listings/${encodeURIComponent(current.id)}/submit`,
          { method: 'POST', body: '{}' },
        );
        setListing(submitted);
        syncFormFromListing(submitted);
        setConfirmation({ kind: 'INITIAL', listingId: submitted.id });
        return;
      }

      setListing(patched);
      syncFormFromListing(patched);
      setSaved(
        current.moderationStatus === 'REJECTED'
          ? 'Değişikliklerin kaydedildi. Hazır olduğunda onaya gönderebilirsin.'
          : 'Taslağın kaydedildi. İstediğin zaman devam edebilirsin.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  if (fatal) {
    return (
      <PageContainer>
        <div className="py-8">
          <ResourceError error={fatal} retry={() => window.location.reload()} />
        </div>
      </PageContainer>
    );
  }

  const primaryLabel = busy
    ? 'Gönderiliyor…'
    : isPending
      ? 'Değişiklikleri kaydet'
      : isApproved
        ? 'Düzenlemeyi onaya gönder'
        : 'Onaya gönder';

  return (
    <PageContainer size="content">
      <div className="py-8 md:py-12">
        <ButtonLink href="/profil/ilanlarim" variant="ghost">
          <ArrowLeft size={18} aria-hidden="true" />
          İlanlarım
        </ButtonLink>
        <h1 className="mt-5 text-3xl font-extrabold">{initialId ? 'İlanını düzenle' : 'Bir fotoğrafla başla.'}</h1>
        <p className="mt-2 mb-6 text-[var(--muted)]">
          Kitabın sende başladığı hikâyeye kampüste devam etsin.
        </p>

        {initializing ? (
          <p role="status">Taslak hazırlanıyor…</p>
        ) : (
          <>
            {isRemoved && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">Bu ilan yayından kaldırıldığı için düzenlenemez.</p>
                    {listing?.removalReason && (
                      <p className="text-sm break-words">
                        <span className="font-semibold">Gerekçe:</span> {listing.removalReason}
                      </p>
                    )}
                    <div className="pt-2">
                      <ButtonLink href="/profil/ilanlarim?tab=removed" variant="secondary" size="sm">
                        İlanlarıma dön
                      </ButtonLink>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!isRemoved && !isEditableStatus && listing && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">Bu ilan mevcut durumunda düzenlenemez.</p>
                    <p className="text-sm">
                      Teslim sürecindeki, tamamlanan veya arşivlenen ilanlarda değişiklik yapılamaz.
                    </p>
                    <div className="pt-2">
                      <ButtonLink href={`/ilan/${encodeURIComponent(listing.id)}`} variant="secondary" size="sm">
                        İlanı görüntüle
                      </ButtonLink>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isRejected && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">İlanın reddedildi</p>
                    {listing?.rejectionReason && (
                      <p className="text-sm break-words">
                        <span className="font-semibold">Gerekçe:</span> {listing.rejectionReason}
                      </p>
                    )}
                    <p className="text-sm">
                      Gerekli düzenlemeleri yaptıktan sonra ilanını tekrar onaya gönderebilirsin.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {isPending && !confirmation && (
              <div
                role="status"
                className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
              >
                <div className="flex items-start gap-3">
                  <Clock size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p className="text-sm font-medium">
                    İlanın şu an yönetici incelemesinde. Yaptığın değişiklikler mevcut inceleme kaydını günceller.
                  </p>
                </div>
              </div>
            )}

            {isApproved && isEditable && (
              <div className="mb-6 space-y-3">
                <div
                  role="status"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--ink)]"
                >
                  <div className="flex items-start gap-3">
                    <Info size={20} className="mt-0.5 shrink-0 text-[var(--forest)]" aria-hidden="true" />
                    <p className="text-sm font-medium">
                      Değişikliklerin yönetici onayından sonra yayına yansır; o zamana kadar ilanın mevcut haliyle
                      yayında kalır.
                    </p>
                  </div>
                </div>

                {listing?.hasPendingEdit && listing.pendingEdit && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label="Bekleyen düzenleme" tone="attention" />
                      <span className="text-sm font-semibold">Önerilen değişikliklerin formda yüklü</span>
                    </div>
                    <p className="mt-2 text-sm">
                      Şu an yönetici onayı bekleyen bir düzenlemen var. Yeni değişiklik kaydedersen mevcut bekleyen
                      düzenleme güncellenir.
                    </p>
                  </div>
                )}

                {!listing?.hasPendingEdit && listing?.lastRejectedEditReason && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
                  >
                    <div className="flex items-start gap-3">
                      <AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 space-y-1">
                        <p className="font-bold">Son düzenlemen reddedildi</p>
                        <p className="text-sm break-words">
                          <span className="font-semibold">Gerekçe:</span> {listing.lastRejectedEditReason}
                        </p>
                        <p className="text-sm">
                          İlanın mevcut haliyle yayında kalmaya devam ediyor. Düzenleyip yeniden onaya gönderebilirsin.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {confirmation && (
              <div
                role="status"
                className="mb-6 rounded-xl border border-[#b7d36a] bg-[#eaf3cc] p-5 text-[#233512]"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-2">
                    <p className="font-bold">
                      {confirmation.kind === 'INITIAL'
                        ? 'İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak.'
                        : 'Düzenlemen yönetici onayı bekliyor.'}
                    </p>
                    {confirmation.kind === 'EDIT' && (
                      <p className="text-sm">Onaylanana kadar ilanın mevcut haliyle yayında kalır.</p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <ButtonLink href="/profil/ilanlarim" size="sm">
                        İlanlarım
                      </ButtonLink>
                      <ButtonLink
                        href={`/ilan/${encodeURIComponent(confirmation.listingId)}`}
                        variant="secondary"
                        size="sm"
                      >
                        İlanı görüntüle
                      </ButtonLink>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <section className="mb-8">
              <h2 className="mb-3 text-lg font-bold">
                1. Kitabının fotoğrafları ({activeImageCount}/{maxListingImages})
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {listing?.images.map((image) => {
                  const badge = imageBadge(image);
                  const isMarkedDelete = image.revisionState === 'PROPOSED_DELETE';
                  return (
                    <div
                      key={image.id}
                      className="relative aspect-[4/3] overflow-hidden rounded-xl bg-[var(--surface)]"
                    >
                      {/* The browser requests private image URLs with the viewer's session. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.imageUrl}
                        alt="Kitap fotoğrafı"
                        className={`h-full w-full object-cover ${isMarkedDelete ? 'opacity-45' : ''}`}
                      />
                      {badge && (
                        <StatusBadge
                          label={badge.label}
                          tone={badge.tone}
                          className="absolute left-2 top-2 max-w-[calc(100%-3.5rem)]"
                        />
                      )}
                      {isEditable && !isMarkedDelete && (
                        <button
                          disabled={busy}
                          type="button"
                          onClick={() => void removeImage(image.id)}
                          aria-label="Fotoğrafı kaldır"
                          className="absolute right-2 top-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-[var(--ink)] shadow-sm"
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}

                <label
                  className={`relative flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-[var(--surface)] p-3 text-center ${
                    !isEditable || activeImageCount >= maxListingImages
                      ? 'cursor-not-allowed opacity-60'
                      : 'cursor-pointer'
                  }`}
                >
                  <Camera size={28} aria-hidden="true" />
                  <span className="font-semibold">
                    {busy
                      ? 'Yükleniyor…'
                      : activeImageCount >= maxListingImages
                        ? '6 fotoğraf sınırına ulaştın'
                        : 'Birden fazla fotoğraf ekle'}
                  </span>
                  <span className="text-xs text-[var(--muted)]">JPEG, PNG, WebP · 8 MB · en fazla 6</span>
                  <input
                    type="file"
                    aria-label="Kitap fotoğrafı yükle"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={busy || !isEditable || activeImageCount >= maxListingImages}
                    onChange={(e) => {
                      const selected = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      void upload(selected);
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  />
                </label>
              </div>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Kişisel bilgi ve konum içermeyen, kendi çektiğin fotoğrafları kullan. Güvenlik için her fotoğraf
                yönetici onayından geçer; onaylanana kadar yalnızca sen görürsün.
              </p>
            </section>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveListing(true);
              }}
              className="space-y-5"
            >
              <h2 className="text-lg font-bold">2. Kitabı tanıtalım</h2>
              <Input
                name="title"
                label="İlan başlığı"
                placeholder="Örn. Termodinamik II — Çengel"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!isEditable}
                maxLength={120}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="campus-field__label">
                  Ders
                  <select
                    name="courseId"
                    className="campus-input mt-2 w-full"
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    disabled={!isEditable}
                  >
                    <option value="">Ders seç (isteğe bağlı)</option>
                    {meta?.courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="campus-field__label">
                  Kitabın durumu
                  <select
                    name="condition"
                    className="campus-input mt-2 w-full"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as FormCondition)}
                    disabled={!isEditable}
                  >
                    <option value="LIKE_NEW">Yeni gibi</option>
                    <option value="GOOD">İyi</option>
                    <option value="FAIR">Kullanılmış</option>
                  </select>
                </label>

                <fieldset className="sm:col-span-2" disabled={!isEditable}>
                  <legend className="campus-field__label">Nasıl vermek istiyorsun?</legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--forest)] has-[:checked]:bg-[#f3f8e4]">
                      <input
                        type="radio"
                        name="priceMode"
                        value="FREE"
                        checked={priceMode === 'FREE'}
                        onChange={() => setPriceMode('FREE')}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-bold">Karşılıksız</span>
                        <span className="text-sm text-[var(--muted)]">Kitabı ihtiyacı olan birine hediye et.</span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--forest)] has-[:checked]:bg-[#f3f8e4]">
                      <input
                        type="radio"
                        name="priceMode"
                        value="SWAP"
                        checked={priceMode === 'SWAP'}
                        onChange={() => setPriceMode('SWAP')}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-bold">Takas</span>
                        <span className="text-sm text-[var(--muted)]">Karşılığında başka bir kitap iste.</span>
                      </span>
                    </label>
                  </div>
                </fieldset>
              </div>

              <label className="campus-field__label block">
                Açıklama
                <textarea
                  name="description"
                  className="campus-input mt-2 min-h-36 w-full"
                  placeholder="Baskı, notlar, yıpranma… Sonraki sahibinin bilmesi gerekenler."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={!isEditable}
                  maxLength={3000}
                />
              </label>

              <p className="text-sm text-[var(--muted)]">
                Kampüs360’ta fiyat yok: kitaplar karşılıksız ya da takasla el değiştirir. İlanın yönetici onayından
                sonra kampüste görünür; ihtiyacı olan kişi ilanına talip olur, sen birini seçersin ve kampüste
                güvenli, ortak bir alanda buluşursunuz.
              </p>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">
                  {error}
                </p>
              )}

              {saved && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-lg bg-[#eaf3cc] p-4 font-semibold text-[#233512]"
                >
                  <Check size={20} className="shrink-0" aria-hidden="true" />
                  {saved}
                </p>
              )}

              <div className="flex flex-wrap gap-3 border-t border-gray-200 pt-5">
                {isEditable && (isDraft || isRejected) && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void saveListing(false)}
                  >
                    {isRejected ? 'Değişiklikleri kaydet' : 'Taslağı kaydet'}
                  </Button>
                )}

                {isEditable && (
                  <Button type="submit" disabled={busy}>
                    <Send size={18} aria-hidden="true" />
                    {primaryLabel}
                  </Button>
                )}

                {listing && (
                  <ButtonLink href={`/ilan/${encodeURIComponent(listing.id)}`} variant="ghost">
                    {isDraft ? 'Önizleme' : 'İlanı görüntüle'}
                  </ButtonLink>
                )}
              </div>
            </form>
          </>
        )}
      </div>
    </PageContainer>
  );
}
