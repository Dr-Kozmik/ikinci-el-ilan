'use client';

import { FileSpreadsheet, FileText, Image as ImageIcon, Paperclip, Presentation, Upload, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { StatusBadge } from '@/components/ui';
import { ClientError } from '@/features/client/api';
import { formatFileSize } from '@/features/listings/categories';
import {
  FORUM_ATTACHMENT_LIMITS,
  type ForumAttachmentDTO,
  type ForumAttachmentKind,
} from '../contracts';

export type UploadProgressState = {
  currentIndex: number;
  total: number;
  fileName: string;
  percent: number;
};

const EXTENSION_TO_KIND: Record<string, ForumAttachmentKind> = {
  '.jpg': 'IMAGE',
  '.jpeg': 'IMAGE',
  '.png': 'IMAGE',
  '.webp': 'IMAGE',
  '.pdf': 'PDF',
  '.docx': 'DOCX',
  '.pptx': 'PPTX',
  '.xlsx': 'XLSX',
  '.txt': 'TXT',
};

const ALLOWED_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);

export const ATTACHMENT_KIND_SHORT_LABEL: Record<ForumAttachmentKind, string> = {
  PDF: 'PDF',
  DOCX: 'DOCX',
  PPTX: 'PPTX',
  XLSX: 'XLSX',
  TXT: 'TXT',
  IMAGE: 'Görsel',
};

export function inferForumAttachmentKind(file: File): ForumAttachmentKind | null {
  const lower = file.name.trim().toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = lower.slice(dot);
  const kind = EXTENSION_TO_KIND[ext] ?? null;
  if (!kind) return null;
  if (file.type && !ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return null;
  }
  return kind;
}

export function validateForumAttachmentCandidates(
  candidates: readonly File[],
  currentCount: number,
  maxPerItem: number = FORUM_ATTACHMENT_LIMITS.maxPerItem,
): { accepted: File[]; error: string | null } {
  const accepted: File[] = [];
  const errors: string[] = [];

  for (const file of candidates) {
    const kind = inferForumAttachmentKind(file);
    if (!kind) {
      errors.push(
        `Desteklenmeyen dosya türü: "${file.name}". Yalnızca JPEG, PNG, WebP, PDF, DOCX, PPTX, XLSX ve TXT dosyaları yüklenebilir.`,
      );
      continue;
    }
    if (file.size <= 0) {
      errors.push(`Boş dosya yüklenemez: "${file.name}".`);
      continue;
    }
    if (file.size > FORUM_ATTACHMENT_LIMITS.maxBytes) {
      errors.push(`"${file.name}": ${FORUM_ATTACHMENT_LIMITS.tooLargeMessage}`);
      continue;
    }
    if (currentCount + accepted.length >= maxPerItem) {
      errors.push(FORUM_ATTACHMENT_LIMITS.tooManyMessage);
      break;
    }
    accepted.push(file);
  }

  return {
    accepted,
    error: errors.length > 0 ? errors[0] : null,
  };
}

/**
 * Uploads a single forum attachment via XMLHttpRequest so callers can render live 0-100% progress.
 */
export function uploadForumAttachmentWithProgress(
  url: string,
  file: File,
  onProgress: (pct: number) => void,
): Promise<ForumAttachmentDTO> {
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
        resolve(body as ForumAttachmentDTO);
        return;
      }
      const err = body as { message?: string; code?: string } | null;
      reject(
        new ClientError(
          err?.message ?? 'Ek dosya yüklenemedi. Tekrar dene.',
          xhr.status,
          err?.code ?? 'UPLOAD_FAILED',
        ),
      );
    };

    xhr.onerror = () => {
      reject(new ClientError('Bağlantı kurulamadı. Tekrar dene.', 0, 'NETWORK'));
    };

    xhr.onabort = () => {
      reject(new ClientError('Yükleme iptal edildi.', 0, 'ABORTED'));
    };

    const formData = new FormData();
    formData.set('file', file);
    xhr.send(formData);
  });
}

function AttachmentKindIcon({ kind }: { kind: ForumAttachmentKind }) {
  switch (kind) {
    case 'IMAGE':
      return <ImageIcon size={20} aria-hidden="true" />;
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

export type AttachmentPickerProps = {
  /** Staged files waiting to be uploaded (controlled). */
  files: File[];
  onChange: (files: File[]) => void;
  /** Number of already-uploaded attachments on the topic/post. */
  existingCount?: number;
  /** Optional direct-upload callback (e.g. in edit mode where the topic/post id already exists). */
  onDirectSelect?: (files: File[]) => void;
  /** Disables picking/removing while a submission or upload is active. */
  disabled?: boolean;
  /** Live upload progress shown as an accessible progressbar. */
  uploadProgress?: UploadProgressState | null;
  /** Custom input id. */
  id?: string;
  /** Accessible field label. */
  label?: string;
  /** Compact spacing for replies or inline editors. */
  compact?: boolean;
};

export function AttachmentPicker({
  files,
  onChange,
  existingCount = 0,
  onDirectSelect,
  disabled = false,
  uploadProgress = null,
  id,
  label = 'Ek dosyalar (isteğe bağlı)',
  compact = false,
}: AttachmentPickerProps) {
  const generatedId = useId();
  const inputId = id ?? `forum-attach-${generatedId}`;
  const hintId = `${inputId}-hint`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const totalCount = existingCount + files.length;
  const remaining = Math.max(0, FORUM_ATTACHMENT_LIMITS.maxPerItem - totalCount);
  const pickerDisabled = disabled || remaining === 0;

  const previews = useMemo(
    () =>
      files.map((file, index) => {
        const kind = inferForumAttachmentKind(file) ?? 'TXT';
        return {
          key: `${file.name}-${file.size}-${file.lastModified}-${index}`,
          file,
          kind,
          previewUrl: kind === 'IMAGE' ? URL.createObjectURL(file) : null,
        };
      }),
    [files],
  );

  useEffect(() => {
    return () => {
      for (const item of previews) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [previews]);

  function handleIncoming(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;

    const { accepted, error } = validateForumAttachmentCandidates(incoming, totalCount);
    setValidationError(error);

    if (accepted.length === 0) return;

    if (onDirectSelect) {
      onDirectSelect(accepted);
    } else {
      onChange([...files, ...accepted]);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      handleIncoming(event.target.files);
    }
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!pickerDisabled) {
      setDragOver(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (pickerDisabled) return;
    if (event.dataTransfer.files?.length) {
      handleIncoming(event.dataTransfer.files);
    }
  }

  function removeStaged(index: number) {
    setValidationError(null);
    onChange(files.filter((_, i) => i !== index));
  }

  return (
    <div className={`campus-field forum-attach-picker${compact ? ' forum-attach-picker--compact' : ''}`}>
      <div className="forum-attach-picker__head">
        <label htmlFor={inputId} className="campus-field__label">
          <Paperclip size={15} aria-hidden="true" />
          <span>{label}</span>
        </label>
        <span className="forum-attach-picker__counter" aria-live="polite">
          {totalCount}/{FORUM_ATTACHMENT_LIMITS.maxPerItem} ek
        </span>
      </div>

      <div
        className={`forum-attach-dropzone${dragOver ? ' forum-attach-dropzone--over' : ''}${pickerDisabled ? ' forum-attach-dropzone--disabled' : ''}`}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={FORUM_ATTACHMENT_LIMITS.accept}
          disabled={pickerDisabled}
          onChange={handleInputChange}
          aria-describedby={hintId}
          className="forum-attach-input"
          tabIndex={-1}
        />
        <div className="forum-attach-dropzone__content">
          <button
            type="button"
            disabled={pickerDisabled}
            onClick={() => inputRef.current?.click()}
            className="campus-button campus-button--secondary campus-button--sm"
          >
            <Upload size={16} aria-hidden="true" />
            {remaining === 0 ? 'Ek sınırına ulaşıldı' : 'Dosya seç'}
          </button>
          <span className="forum-attach-dropzone__prompt">
            {remaining === 0
              ? 'Yeni ek eklemek için önce mevcut eklerden birini kaldır.'
              : 'veya dosyaları bu alana sürükleyip bırak'}
          </span>
        </div>
      </div>

      <p id={hintId} className="campus-field__hint">
        En fazla 5 ek · Dosya başı en fazla 10 MB · JPEG, PNG, WebP, PDF, DOCX, PPTX, XLSX, TXT
      </p>

      {validationError && (
        <p role="alert" className="forum-note forum-note--error">
          {validationError}
        </p>
      )}

      {uploadProgress && (
        <div className="forum-attach-progress-box" aria-live="polite">
          <div className="forum-attach-progress-box__meta">
            <span className="forum-attach-progress-box__name">
              Yükleniyor ({uploadProgress.currentIndex}/{uploadProgress.total}): {uploadProgress.fileName}
            </span>
            <span className="forum-attach-progress-box__pct">%{uploadProgress.percent}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Ek dosya yükleme ilerlemesi"
            aria-valuenow={uploadProgress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="forum-attach-progress"
          >
            <div className="forum-attach-progress__bar" style={{ width: `${uploadProgress.percent}%` }} />
          </div>
        </div>
      )}

      {previews.length > 0 && (
        <ul className="forum-attach-staged-list" aria-label="Seçilen ek dosyalar">
          {previews.map((item, index) => (
            <li key={item.key} className="forum-attach-staged-item">
              {item.previewUrl ? (
                /* Local object URL preview for staged image before upload. */
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={item.previewUrl} alt={item.file.name} className="forum-attach-staged-item__thumb" />
              ) : (
                <div className="forum-attach-staged-item__icon">
                  <AttachmentKindIcon kind={item.kind} />
                </div>
              )}
              <div className="forum-attach-staged-item__meta">
                <span className="forum-attach-staged-item__name">{item.file.name}</span>
                <div className="forum-attach-staged-item__sub">
                  <StatusBadge label={ATTACHMENT_KIND_SHORT_LABEL[item.kind]} tone="neutral" />
                  <span>{formatFileSize(item.file.size)}</span>
                </div>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeStaged(index)}
                aria-label={`${item.file.name} ekini kaldır`}
                className="campus-button campus-button--ghost campus-button--icon forum-attach-remove"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
