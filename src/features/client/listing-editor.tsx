'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  File,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Info,
  Presentation,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, ButtonLink, Input, PageContainer, StatusBadge } from '@/components/ui';
import {
  CATEGORY_DEFINITIONS,
  categoryAllowsDigital,
  categoryRequiresDigital,
  fileKindLabel,
  formatFileSize,
  resolveMaterialType,
  type ListingCategoryValue,
  type ListingFileKindValue,
  type ListingMaterialTypeValue,
} from '@/features/listings/categories';
import {
  maxListingFileBytes,
  LISTING_LIMITS,
  maxListingFiles,
  maxListingImageBytes,
  maxListingImages,
  type ListingDetailDTO,
  type ListingFileDTO,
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

type FileUploadProgress = {
  current: number;
  total: number;
  percent: number;
};

const DIGITAL_FILE_ACCEPT = '.pdf,.docx,.pptx,.xlsx,.txt,.jpg,.jpeg,.png,.webp';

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

function fileBadge(file: ListingFileDTO) {
  if (file.revisionState === 'PROPOSED') {
    return { label: 'Yeni (onay bekliyor)', tone: 'attention' as const };
  }
  if (file.revisionState === 'PROPOSED_DELETE') {
    return { label: 'Kaldırılacak (onay bekliyor)', tone: 'negative' as const };
  }
  return null;
}

function FileKindIcon({ kind }: { kind: ListingFileKindValue }) {
  switch (kind) {
    case 'PDF':
    case 'DOCX':
    case 'TXT':
      return <FileText size={20} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'XLSX':
      return <FileSpreadsheet size={20} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'PPTX':
      return <Presentation size={20} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    case 'IMAGE':
      return <ImageIcon size={20} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
    default:
      return <File size={20} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />;
  }
}

function uploadFileWithProgress(
  url: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<ListingFileDTO> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(body as ListingFileDTO);
        return;
      }
      const err = body as { message?: string; code?: string } | null;
      reject(
        new ClientError(
          err?.message ?? 'Dosya yüklenemedi. Tekrar dene.',
          xhr.status,
          err?.code ?? 'UPLOAD_FAILED',
        ),
      );
    };

    xhr.onerror = () => {
      reject(new ClientError('Bağlantı kurulamadı. Tekrar dene.', 0, 'NETWORK'));
    };

    const formData = new FormData();
    formData.set('file', file);
    xhr.send(formData);
  });
}

export function ListingEditor({ id: initialId }: { id?: string }) {
  const [listing, setListing] = useState<ListingDetailDTO | null>(null);
  const [meta, setMeta] = useState<ListingMetadataDTO | null>(null);
  const [category, setCategory] = useState<ListingCategoryValue>('BOOK');
  const [materialType, setMaterialType] = useState<ListingMaterialTypeValue>('PHYSICAL');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<FormCondition>('GOOD');
  const [courseId, setCourseId] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [fileUploadProgress, setFileUploadProgress] = useState<FileUploadProgress | null>(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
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
    const nextCategory = source.category ?? 'BOOK';
    const nextMaterialType = resolveMaterialType(nextCategory, source.materialType);
    setCategory(nextCategory);
    setMaterialType(nextMaterialType);
    setTitle(source.title ?? '');
    setDescription(source.description ?? '');
    setCondition(source.condition ?? 'GOOD');
    setCourseId(source.courseId ?? '');
    setRightsConfirmed(Boolean(detail.rightsConfirmedAt));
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

  const isDigital = materialType === 'DIGITAL';
  const canChooseMaterialType = categoryAllowsDigital(category) && !categoryRequiresDigital(category);

  const activeImageCount = listing
    ? listing.images.filter((image) => image.revisionState !== 'PROPOSED_DELETE').length
    : 0;

  const activeFileCount = listing
    ? (listing.files ?? []).filter((file) => file.revisionState !== 'PROPOSED_DELETE').length
    : 0;

  function handleCategoryChange(nextCategory: ListingCategoryValue) {
    setCategory(nextCategory);
    setMaterialType((prev) => resolveMaterialType(nextCategory, prev));
  }

  async function ensureDraft(
    targetCategory: ListingCategoryValue = category,
    targetMaterialType: ListingMaterialTypeValue = materialType,
  ): Promise<ListingDetailDTO> {
    if (listing) {
      if (listing.materialType !== targetMaterialType) {
        const synced = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(listing.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            category: targetCategory,
            materialType: targetMaterialType,
            condition: targetMaterialType === 'DIGITAL' ? null : condition,
          }),
        });
        setListing(synced);
        return synced;
      }
      return listing;
    }

    const created = await request<ListingDetailDTO>('/api/listings', {
      method: 'POST',
      body: JSON.stringify({
        category: targetCategory,
        materialType: targetMaterialType,
        condition: targetMaterialType === 'DIGITAL' ? null : condition,
      }),
    });
    setListing(created);
    window.history.replaceState(null, '', `/ilan/${encodeURIComponent(created.id)}/duzenle`);
    return created;
  }

  async function uploadImages(files: File[]) {
    if (!files.length || busy || !isEditable) return;
    if (files.length + activeImageCount > maxListingImages) {
      setError(`İlana toplam en fazla ${maxListingImages} fotoğraf ekleyebilirsin. Daha az fotoğraf seç.`);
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
      current = await ensureDraft(category, 'PHYSICAL');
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

  async function uploadDigitalFiles(selectedFiles: File[]) {
    if (!selectedFiles.length || busy || !isEditable) return;
    if (selectedFiles.length + activeFileCount > maxListingFiles) {
      setError(`İlana toplam en fazla ${maxListingFiles} dosya ekleyebilirsin. Daha az dosya seç.`);
      return;
    }
    if (selectedFiles.some((file) => file.size > maxListingFileBytes)) {
      setError('Her dosya en fazla 20 MB olabilir.');
      return;
    }

    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);
    let current: ListingDetailDTO | null = null;
    let uploaded = 0;

    try {
      current = await ensureDraft(category, 'DIGITAL');
      for (const file of selectedFiles) {
        const index = uploaded + 1;
        setFileUploadProgress({ current: index, total: selectedFiles.length, percent: 0 });
        await uploadFileWithProgress(
          `/api/listings/${encodeURIComponent(current.id)}/files`,
          file,
          (percent) => {
            setFileUploadProgress({ current: index, total: selectedFiles.length, percent });
          },
        );
        uploaded++;
        setSaved(`${uploaded} / ${selectedFiles.length} dosya yüklendi.`);
      }
      setSaved(
        current.moderationStatus === 'APPROVED'
          ? `${uploaded} dosya düzenleme önerisine eklendi. Yönetici onayından sonra yayına yansır.`
          : `${uploaded} dosya yüklendi. Dosyalar yönetici onayından sonra indirmeye açılır.`,
      );
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'Dosya yüklenemedi.'} ${
          uploaded > 0 ? `${uploaded} dosya kaydedildi; taslağın korundu.` : ''
        }`.trim(),
      );
    } finally {
      setFileUploadProgress(null);
      if (current) {
        try {
          const refreshed = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(current.id)}`);
          setListing(refreshed);
        } catch {
          setError('Dosyalar kaydedildi fakat liste yenilenemedi. Sayfayı yenile.');
        }
      }
      setBusy(false);
    }
  }

  async function removeDigitalFile(fileId: string) {
    if (!listing || busy || !isEditable) return;
    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);
    try {
      await request(`/api/listings/${encodeURIComponent(listing.id)}/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
      });
      const refreshed = await request<ListingDetailDTO>(`/api/listings/${encodeURIComponent(listing.id)}`);
      setListing(refreshed);
      const markedForDelete = (refreshed.files ?? []).some(
        (file) => file.id === fileId && file.revisionState === 'PROPOSED_DELETE',
      );
      if (markedForDelete) {
        setSaved('Dosya kaldırma isteği düzenleme önerisine eklendi. Yönetici onayından sonra kaldırılır.');
      } else {
        setSaved('Dosya kaldırıldı.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dosya silinemedi.');
    } finally {
      setBusy(false);
    }
  }

  /** Mirrors the server rules (LISTING_LIMITS) so members see what to fix before sending. */
  function validateContent(submitForReview: boolean) {
    const next: { title?: string; description?: string } = {};
    const t = title.trim();
    const d = description.trim();
    if (submitForReview || t.length > 0) {
      if (t.length < LISTING_LIMITS.titleMin) next.title = `Başlık en az ${LISTING_LIMITS.titleMin} karakter olmalı.`;
    }
    if (submitForReview || d.length > 0) {
      if (d.length < LISTING_LIMITS.descriptionMin) {
        next.description = `Açıklama en az ${LISTING_LIMITS.descriptionMin} karakter olmalı. Şu an ${d.length} karakter; materyali birkaç cümleyle anlat.`;
      }
    }
    return next;
  }

  function showFieldErrors(next: { title?: string; description?: string }) {
    setFieldErrors(next);
    if (next.title) titleRef.current?.focus();
    else if (next.description) descriptionRef.current?.focus();
  }

  async function saveListing(submitForReview: boolean) {
    if (busy || !isEditable) return;

    const contentErrors = validateContent(submitForReview);
    if (contentErrors.title || contentErrors.description) {
      showFieldErrors(contentErrors);
      setError('Formda düzeltilmesi gereken alanlar var.');
      return;
    }
    setFieldErrors({});

    if (submitForReview && isDigital) {
      if (activeFileCount < 1) {
        setError('Dijital kaynak ilanını onaya göndermek için en az 1 dosya yüklemelisin.');
        return;
      }
      if (!rightsConfirmed) {
        setError('Dijital kaynak göndermek için paylaşım ve telif hakkı onayını işaretlemelisin.');
        return;
      }
    }

    setBusy(true);
    setError('');
    setSaved('');
    setConfirmation(null);

    try {
      const current = await ensureDraft(category, materialType);
      const payload = {
        title,
        description,
        category,
        materialType,
        condition: isDigital ? null : condition,
        courseId: courseId || null,
        ...(isDigital ? { rightsConfirmed } : {}),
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
          {
            method: 'POST',
            body: JSON.stringify(isDigital ? { rightsConfirmed } : {}),
          },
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
      if (e instanceof ClientError && e.fieldErrors) {
        const fe = e.fieldErrors as Record<string, string[] | undefined>;
        const next = { title: fe.title?.[0], description: fe.description?.[0] };
        if (next.title || next.description) showFieldErrors(next);
      }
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
        <h1 className="mt-5 text-3xl font-extrabold">
          {initialId ? 'İlanını düzenle' : 'Materyalini paylaş'}
        </h1>
        <p className="mt-2 mb-6 text-[var(--muted)]">
          Sende durmasın, geleceğe ulaşsın. Kitaplarını, ders notlarını, araç gereçlerini veya dijital kaynaklarını kampüsle paylaş.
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
                      <p className="break-words text-sm">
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
                      <p className="break-words text-sm">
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
                    <Info size={20} className="mt-0.5 shrink-0 text-[var(--navy)]" aria-hidden="true" />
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
                        <p className="break-words text-sm">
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
                className="mb-6 rounded-xl border border-[var(--support)] bg-[var(--support-soft)] p-5 text-[var(--support-ink)]"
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

            <section className="mb-8 space-y-4">
              <h2 className="text-lg font-bold">1. Kategori ve materyal tipi</h2>

              <label className="campus-field block">
                <span className="campus-field__label">Kategori</span>
                <select
                  name="category"
                  className="campus-input"
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as ListingCategoryValue)}
                  disabled={!isEditable || busy}
                >
                  {CATEGORY_DEFINITIONS.map((def) => (
                    <option key={def.value} value={def.value}>
                      {def.label}
                    </option>
                  ))}
                </select>
              </label>

              {canChooseMaterialType && (
                <fieldset disabled={!isEditable || busy}>
                  <legend className="campus-field__label">Materyal tipi</legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--navy)] has-[:checked]:bg-[var(--navy-soft)]">
                      <input
                        type="radio"
                        name="materialType"
                        value="PHYSICAL"
                        checked={materialType === 'PHYSICAL'}
                        onChange={() => setMaterialType('PHYSICAL')}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-bold">Fiziksel materyal</span>
                        <span className="text-sm text-[var(--muted)]">
                          Kampüste elden teslim edilecek basılı not veya materyal.
                        </span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--navy)] has-[:checked]:bg-[var(--navy-soft)]">
                      <input
                        type="radio"
                        name="materialType"
                        value="DIGITAL"
                        checked={materialType === 'DIGITAL'}
                        onChange={() => setMaterialType('DIGITAL')}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-bold">Dijital kaynak</span>
                        <span className="text-sm text-[var(--muted)]">
                          PDF, sunum, belge veya görsel dosya olarak indirilebilir.
                        </span>
                      </span>
                    </label>
                  </div>
                </fieldset>
              )}

              {categoryRequiresDigital(category) && (
                <p className="text-sm text-[var(--muted)]">
                  Dijital kaynaklar kategorisindeki paylaşımlar indirilebilir dosya olarak yayınlanır.
                </p>
              )}
            </section>

            {isDigital ? (
              <section className="mb-8">
                <h2 className="mb-3 text-lg font-bold">
                  2. Dijital dosyalar ({activeFileCount}/{maxListingFiles})
                </h2>

                {(listing?.files?.length ?? 0) > 0 && (
                  <ul className="mb-4 space-y-2.5">
                    {listing?.files.map((file) => {
                      const badge = fileBadge(file);
                      const isMarkedDelete = file.revisionState === 'PROPOSED_DELETE';
                      return (
                        <li
                          key={file.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-white p-3.5 ${
                            isMarkedDelete ? 'opacity-55' : ''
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
                              {badge && (
                                <div className="mt-1.5">
                                  <StatusBadge label={badge.label} tone={badge.tone} />
                                </div>
                              )}
                            </div>
                          </div>

                          {isEditable && !isMarkedDelete && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void removeDigitalFile(file.id)}
                              aria-label={`${file.originalName} dosyasını kaldır`}
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-red-50 hover:text-red-800 disabled:opacity-50"
                            >
                              <Trash2 size={18} aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <label
                  className={`relative flex min-h-[136px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-[var(--surface)] p-5 text-center ${
                    !isEditable || activeFileCount >= maxListingFiles
                      ? 'cursor-not-allowed opacity-60'
                      : 'cursor-pointer'
                  }`}
                >
                  <Upload size={28} aria-hidden="true" className="text-[var(--navy)]" />
                  <span className="font-semibold">
                    {fileUploadProgress
                      ? `Yükleniyor (${fileUploadProgress.current}/${fileUploadProgress.total})… %${fileUploadProgress.percent}`
                      : busy
                        ? 'İşleniyor…'
                        : activeFileCount >= maxListingFiles
                          ? `${maxListingFiles} dosya sınırına ulaştın`
                          : 'Dosya seç veya birden fazla dosya ekle'}
                  </span>
                  <span className="text-xs text-[var(--muted)]">
                    PDF, DOCX, PPTX, XLSX, TXT, JPEG, PNG, WebP · dosya başı en fazla 20 MB · en fazla {maxListingFiles} dosya
                  </span>
                  <input
                    type="file"
                    aria-label="Dijital dosya yükle"
                    accept={DIGITAL_FILE_ACCEPT}
                    multiple
                    disabled={busy || !isEditable || activeFileCount >= maxListingFiles}
                    onChange={(e) => {
                      const selectedFiles = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      void uploadDigitalFiles(selectedFiles);
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  />
                </label>

                {fileUploadProgress && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink)]">
                      <span>
                        Dosya yükleniyor ({fileUploadProgress.current}/{fileUploadProgress.total})
                      </span>
                      <span>%{fileUploadProgress.percent}</span>
                    </div>
                    <progress
                      value={fileUploadProgress.percent}
                      max={100}
                      className="mt-2 h-2 w-full overflow-hidden rounded-full accent-[var(--navy)]"
                    />
                  </div>
                )}

                <p className="mt-2 text-sm text-[var(--muted)]">
                  Makro içeren Office dosyaları (.docm, .pptm, .xlsm) kabul edilmez. Tüm dosyalar yönetici onayından
                  sonra kampüs üyelerinin indirmesine açılır.
                </p>
              </section>
            ) : (
              <section className="mb-8">
                <h2 className="mb-3 text-lg font-bold">
                  2. Materyalin fotoğrafları ({activeImageCount}/{maxListingImages})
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
                          alt="Materyal fotoğrafı"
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
                          ? `${maxListingImages} fotoğraf sınırına ulaştın`
                          : 'Birden fazla fotoğraf ekle'}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      JPEG, PNG, WebP · 8 MB · en fazla {maxListingImages}
                    </span>
                    <input
                      type="file"
                      aria-label="Materyal fotoğrafı yükle"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={busy || !isEditable || activeImageCount >= maxListingImages}
                      onChange={(e) => {
                        const selected = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        void uploadImages(selected);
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
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveListing(true);
              }}
              className="space-y-5"
            >
              <h2 className="text-lg font-bold">3. Materyali tanıtalım</h2>
              <Input
                name="title"
                label="İlan başlığı"
                placeholder={
                  isDigital
                    ? 'Örn. Termodinamik II — Vize ve Final Özet Notları'
                    : 'Örn. Termodinamik II — Çengel Ders Kitabı'
                }
                ref={titleRef}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: undefined }));
                }}
                disabled={!isEditable}
                maxLength={LISTING_LIMITS.titleMax}
                error={fieldErrors.title}
              />

              <div className={`grid gap-4 ${isDigital ? '' : 'sm:grid-cols-2'}`}>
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

                {!isDigital && (
                  <label className="campus-field__label">
                    Kullanım durumu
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
                )}
              </div>

              <label className="campus-field__label block">
                Açıklama
                <textarea
                  ref={descriptionRef}
                  aria-invalid={fieldErrors.description ? true : undefined}
                  aria-describedby={fieldErrors.description ? 'listing-description-hint listing-description-error' : 'listing-description-hint'}
                  name="description"
                  className="campus-input mt-2 min-h-36 w-full"
                  placeholder={
                    isDigital
                      ? 'Dosya içeriği, dönem, kapsanan konular… İndirecek öğrencilerin bilmesi gerekenler.'
                      : 'Baskı, kapsam, yıpranma durumu… Sonraki öğrencinin bilmesi gerekenler.'
                  }
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) setFieldErrors((prev) => ({ ...prev, description: undefined }));
                  }}
                  disabled={!isEditable}
                  maxLength={LISTING_LIMITS.descriptionMax}
                />
                <span id="listing-description-hint" className="campus-field__hint mt-1 flex justify-between gap-3">
                  <span>En az {LISTING_LIMITS.descriptionMin} karakter.</span>
                  <span aria-live="polite">
                    {description.trim().length}/{LISTING_LIMITS.descriptionMax}
                  </span>
                </span>
                {fieldErrors.description && (
                  <span id="listing-description-error" role="alert" className="campus-field__error mt-1 block">
                    {fieldErrors.description}
                  </span>
                )}
              </label>

              {isDigital && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <input
                    type="checkbox"
                    name="rightsConfirmed"
                    checked={rightsConfirmed}
                    onChange={(e) => setRightsConfirmed(e.target.checked)}
                    disabled={!isEditable}
                    className="mt-1 h-4 w-4 shrink-0"
                  />
                  <span className="text-sm font-medium text-[var(--ink)]">
                    Bu dosyayı paylaşma hakkım var ve telif hakkı ihlali içermiyor.
                  </span>
                </label>
              )}

              <p className="text-sm text-[var(--muted)]">
                {isDigital
                  ? 'İlanın ve eklediğin dosyalar yönetici onayından sonra kampüs üyelerinin indirmesine açılır.'
                  : 'İlanın yönetici onayından sonra kampüste görünür; ihtiyacı olan öğrenci ilanına talip olur, sen birini seçersin ve kampüste kalabalık, kamusal bir alanda buluşursunuz.'}
              </p>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">
                  {error}
                </p>
              )}

              {saved && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-lg bg-[var(--support-soft)] p-4 font-semibold text-[var(--support-ink)]"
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
