'use client';

import { FolderPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { ClientError, request } from '@/features/client/api';
import { createCategorySchema, FORUM_LIMITS, type ForumCategoryDTO } from '../contracts';

/**
 * Inline "add category" form for verified members. Validates with the same schema as the server, shows server
 * errors (duplicate, daily limit, campus cap) and hands the created category to `onCreated`.
 */
export function CategoryForm({
  onCreated,
  onCancel,
  autoFocus = true,
}: {
  onCreated: (category: ForumCategoryDTO) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const uid = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: Pick<Event, 'preventDefault' | 'stopPropagation'>) {
    // Nested inside the new-topic form: never submit the outer form.
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const parsed = createCategorySchema.safeParse({ name, description });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Kategori bilgilerini kontrol et.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await request<ForumCategoryDTO>('/api/forum/categories', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setName('');
      setDescription('');
      setBusy(false);
      onCreated(created);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ClientError ? e.message : 'Kategori eklenemedi. Tekrar dene.');
    }
  }

  return (
    // A <div role="group"> (not a <form>) so it can sit inside the new-topic <form>; Enter submits it explicitly.
    <div role="group" aria-label="Yeni kategori ekle" className="forum-form forum-category-form">
      {error && (
        <p role="alert" className="forum-note forum-note--error">
          {error}
        </p>
      )}
      <div className="campus-field">
        <label htmlFor={`${uid}-name`} className="campus-field__label">
          Kategori adı
        </label>
        <input
          id={`${uid}-name`}
          className="campus-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit(e);
          }}
          minLength={FORUM_LIMITS.memberCategoryNameMin}
          maxLength={FORUM_LIMITS.memberCategoryNameMax}
          autoFocus={autoFocus}
          autoComplete="off"
          aria-describedby={`${uid}-name-hint`}
        />
        <div id={`${uid}-name-hint`} className="campus-field__hint">
          {name.trim().length}/{FORUM_LIMITS.memberCategoryNameMax} karakter. Harf, rakam, boşluk ve &amp; - &apos; kullanabilirsin.
        </div>
      </div>
      <div className="campus-field">
        <label htmlFor={`${uid}-description`} className="campus-field__label">
          Açıklama (isteğe bağlı)
        </label>
        <input
          id={`${uid}-description`}
          className="campus-input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit(e);
          }}
          maxLength={FORUM_LIMITS.memberCategoryDescriptionMax}
          autoComplete="off"
        />
      </div>
      <p className="campus-field__hint">Kategoriler tüm kampüse açıktır; uygunsuz olanlar moderatörlerce arşivlenir. Günde en fazla 3 kategori ekleyebilirsin.</p>
      <div className="forum-form__actions">
        <button
          type="button"
          onClick={(e) => void submit(e)}
          disabled={busy}
          className="campus-button campus-button--primary campus-button--md"
        >
          {busy ? 'Ekleniyor…' : 'Kategoriyi ekle'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className="campus-button campus-button--secondary campus-button--md">
            Vazgeç
          </button>
        )}
      </div>
    </div>
  );
}

/** Forum home: "Kategori ekle" button that opens the inline form; on success opens the new category. */
export function CategoryCreator({ defaultOpen = false, label = 'Kategori ekle' }: { defaultOpen?: boolean; label?: string }) {
  const router = useRouter();
  const panelId = useId();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="forum-category-add">
      {!open && (
        <button
          type="button"
          className="campus-button campus-button--secondary campus-button--md"
          aria-expanded={false}
          aria-controls={panelId}
          onClick={() => setOpen(true)}
        >
          <FolderPlus size={18} aria-hidden="true" />
          {label}
        </button>
      )}
      {open && (
        <div id={panelId} className="forum-category-add__panel">
          <CategoryForm
            autoFocus={!defaultOpen}
            onCancel={defaultOpen ? undefined : () => setOpen(false)}
            onCreated={(category) => router.push(`/forum/${category.slug}`)}
          />
        </div>
      )}
    </div>
  );
}
