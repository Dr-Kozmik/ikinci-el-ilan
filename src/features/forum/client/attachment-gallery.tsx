'use client';

import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  LogIn,
  Presentation,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBadge } from '@/components/ui';
import { formatFileSize } from '@/features/listings/categories';
import type { ForumAttachmentDTO, ForumAttachmentKind, ForumAttachmentRevisionState } from '../contracts';
import { guestLoginHref } from '../format';

const KIND_BADGE_LABEL: Record<ForumAttachmentKind, string> = {
  PDF: 'PDF',
  DOCX: 'DOCX',
  PPTX: 'PPTX',
  XLSX: 'XLSX',
  TXT: 'TXT',
  IMAGE: 'Görsel',
};

function revisionBadge(state?: ForumAttachmentRevisionState): { label: string; tone: 'attention' | 'negative' } | null {
  if (state === 'PROPOSED') {
    return { label: 'Onay bekliyor', tone: 'attention' };
  }
  if (state === 'PROPOSED_DELETE') {
    return { label: 'Silinme onayı bekliyor', tone: 'negative' };
  }
  return null;
}

function DocumentIcon({ kind }: { kind: ForumAttachmentKind }) {
  switch (kind) {
    case 'PPTX':
      return <Presentation size={20} aria-hidden="true" />;
    case 'XLSX':
      return <FileSpreadsheet size={20} aria-hidden="true" />;
    case 'PDF':
    case 'DOCX':
    case 'TXT':
    default:
      return <FileText size={20} aria-hidden="true" />;
  }
}

function buildDownloadHref(url: string): string {
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

export type AttachmentGalleryProps = {
  attachments: ForumAttachmentDTO[];
  /** Signed-out viewers see images inline and a sign-in link for documents. */
  isGuest?: boolean;
  /** Optional explicit return path for guest sign-in links. */
  returnPath?: string;
  /** Optional remove handler for author edit mode. */
  onRemove?: (attachmentId: string) => void;
  /** Disables remove actions while an async mutation is running. */
  busy?: boolean;
  /** Accessible label for the attachment list container. */
  label?: string;
  /** Compact spacing for replies or preview bands. */
  compact?: boolean;
};

export function AttachmentGallery({
  attachments,
  isGuest = false,
  returnPath,
  onRemove,
  busy = false,
  label = 'Ek dosyalar',
  compact = false,
}: AttachmentGalleryProps) {
  const pathname = usePathname();
  const [activeImageIndex, setActiveImageIndex] = useState<number | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const images = attachments.filter((att) => att.kind === 'IMAGE');
  const documents = attachments.filter((att) => att.kind !== 'IMAGE');
  const currentPath = returnPath ?? pathname ?? '/forum';
  const loginHref = guestLoginHref(currentPath);

  const closeLightbox = useCallback(() => {
    setActiveImageIndex(null);
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  const showPrevious = useCallback(() => {
    setActiveImageIndex((idx) => (idx === null ? null : (idx - 1 + images.length) % images.length));
  }, [images.length]);

  const showNext = useCallback(() => {
    setActiveImageIndex((idx) => (idx === null ? null : (idx + 1) % images.length));
  }, [images.length]);

  useEffect(() => {
    if (activeImageIndex === null) return;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === 'ArrowLeft' && images.length > 1) {
        event.preventDefault();
        showPrevious();
      } else if (event.key === 'ArrowRight' && images.length > 1) {
        event.preventDefault();
        showNext();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeImageIndex, closeLightbox, images.length, showNext, showPrevious]);

  if (attachments.length === 0) return null;

  const activeImage = activeImageIndex !== null ? images[activeImageIndex] ?? null : null;

  return (
    <div
      className={`forum-attachments${compact ? ' forum-attachments--compact' : ''}`}
      role="region"
      aria-label={label}
    >
      {images.length > 0 && (
        <ul className="forum-attach-images" aria-label="Ek görseller">
          {images.map((image, index) => {
            const badge = revisionBadge(image.revisionState);
            const markedDelete = image.revisionState === 'PROPOSED_DELETE';
            return (
              <li
                key={image.id}
                className={`forum-attach-image-card${markedDelete ? ' forum-attach-card--pending-delete' : ''}`}
              >
                <button
                  type="button"
                  onClick={(event) => {
                    triggerRef.current = event.currentTarget;
                    setActiveImageIndex(index);
                  }}
                  aria-label={`${image.originalName} görselini büyüt`}
                  className="forum-attach-image-card__trigger"
                >
                  {/* Authorized forum attachment image URL served by /api/forum/attachments/[id]. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={image.originalName}
                    loading="lazy"
                    className="forum-attach-image-card__img"
                  />
                </button>
                {(badge || (onRemove && !markedDelete)) && (
                  <div className="forum-attach-image-card__bar">
                    {badge && <StatusBadge label={badge.label} tone={badge.tone} />}
                    {onRemove && !markedDelete && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemove(image.id)}
                        aria-label={`${image.originalName} ekini kaldır`}
                        className="campus-button campus-button--ghost campus-button--icon forum-attach-remove"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {documents.length > 0 && (
        <ul className="forum-attach-docs" aria-label="Ek dokümanlar">
          {documents.map((doc) => {
            const badge = revisionBadge(doc.revisionState);
            const markedDelete = doc.revisionState === 'PROPOSED_DELETE';
            return (
              <li
                key={doc.id}
                className={`forum-attach-doc${markedDelete ? ' forum-attach-card--pending-delete' : ''}`}
              >
                <div className="forum-attach-doc__icon">
                  <DocumentIcon kind={doc.kind} />
                </div>
                <div className="forum-attach-doc__info">
                  <span className="forum-attach-doc__name">{doc.originalName}</span>
                  <div className="forum-attach-doc__meta">
                    <StatusBadge label={KIND_BADGE_LABEL[doc.kind]} tone="neutral" />
                    <span>{formatFileSize(doc.sizeBytes)}</span>
                    {badge && <StatusBadge label={badge.label} tone={badge.tone} />}
                  </div>
                </div>
                <div className="forum-attach-doc__actions">
                  {isGuest ? (
                    <Link
                      href={loginHref}
                      rel="nofollow"
                      className="campus-button campus-button--secondary campus-button--sm forum-attach-doc__action"
                    >
                      <LogIn size={16} aria-hidden="true" />
                      İndirmek için giriş yap
                    </Link>
                  ) : (
                    <a
                      href={doc.url}
                      download={doc.originalName}
                      className="campus-button campus-button--secondary campus-button--sm forum-attach-doc__action"
                    >
                      <Download size={16} aria-hidden="true" />
                      İndir
                    </a>
                  )}
                  {onRemove && !markedDelete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemove(doc.id)}
                      aria-label={`${doc.originalName} ekini kaldır`}
                      className="campus-button campus-button--ghost campus-button--icon forum-attach-remove"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {activeImage && (
        <div
          className="forum-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeImage.originalName}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeLightbox();
            }
          }}
        >
          <div className="forum-lightbox__panel">
            <div className="forum-lightbox__head">
              <div className="forum-lightbox__title">
                <strong>{activeImage.originalName}</strong>
                <span>{formatFileSize(activeImage.sizeBytes)}</span>
              </div>
              <div className="forum-lightbox__head-actions">
                <a
                  href={buildDownloadHref(activeImage.url)}
                  download={activeImage.originalName}
                  className="campus-button campus-button--secondary campus-button--sm"
                >
                  <Download size={16} aria-hidden="true" />
                  İndir
                </a>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeLightbox}
                  aria-label="Görsel önizlemeyi kapat"
                  className="campus-button campus-button--navy campus-button--icon"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="forum-lightbox__stage">
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={showPrevious}
                  aria-label="Önceki görsel"
                  className="campus-button campus-button--secondary campus-button--icon forum-lightbox__nav"
                >
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
              )}
              {/* Full-size authorized attachment preview inside lightbox dialog. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeImage.url}
                alt={activeImage.originalName}
                className="forum-lightbox__img"
              />
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={showNext}
                  aria-label="Sonraki görsel"
                  className="campus-button campus-button--secondary campus-button--icon forum-lightbox__nav"
                >
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
