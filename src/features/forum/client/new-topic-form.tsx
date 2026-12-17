'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ClientError, request } from '@/features/client/api';
import { FORUM_LIMITS, type ForumCategoryDTO, type ForumTopicDTO } from '../contracts';
import { mentionsContactDetails } from '../policy';
import { CategoryForm } from './category-form';

export function NewTopicForm({ categories: initialCategories, initialCategoryId }: { categories: ForumCategoryDTO[]; initialCategoryId?: string }) {
  const router = useRouter();
  const [categories, setCategories] = useState(initialCategories);
  const [adding, setAdding] = useState(initialCategories.length === 0);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? categories[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const topic = await request<ForumTopicDTO>('/api/forum/topics', {
        method: 'POST',
        body: JSON.stringify({ categoryId, title, body }),
      });
      router.push(`/forum/konu/${topic.id}`);
    } catch (e) {
      setBusy(false);
      if (e instanceof ClientError) {
        setError(e.message);
      } else {
        setError('Konu açılamadı. Tekrar dene.');
      }
    }
  }

  const privacy = mentionsContactDetails(`${title}\n${body}`);
  return (
    <form onSubmit={submit} className="forum-form">
      {error && (
        <p role="alert" className="forum-note forum-note--error">
          {error}
        </p>
      )}
      <p className="forum-note">Konun yönetici onayından sonra yayınlanacak.</p>
      <p className="forum-note">
        İlan paylaşmak için İlan paylaş’ı kullan; forumda satış/takas yasaktır. E-posta veya telefon gibi kişisel bilgiler paylaşma.
      </p>
      <div className="campus-field">
        <label htmlFor="topic-category" className="campus-field__label">
          Kategori
        </label>
        {categories.length > 0 && (
          <select id="topic-category" className="campus-input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        )}
        {categories.length === 0 && (
          <p className="forum-note">Forumda henüz kategori yok. Konu açmak için önce bir kategori ekle; diğer üyeler de kullanabilir.</p>
        )}
        {createdName && !adding && (
          <p role="status" className="forum-note forum-note--ok">
            “{createdName}” kategorisi eklendi ve seçildi.
          </p>
        )}
        {adding ? (
          <div className="forum-category-add__panel">
            <CategoryForm
              onCancel={categories.length > 0 ? () => setAdding(false) : undefined}
              onCreated={(category) => {
                setCategories((current) => [...current, category]);
                setCategoryId(category.id);
                setCreatedName(category.name);
                setAdding(false);
              }}
            />
          </div>
        ) : (
          <p className="forum-category-add__prompt">
            Aradığın kategori yok mu?{' '}
            <button type="button" className="forum-link-button" onClick={() => setAdding(true)}>
              Yeni kategori ekle
            </button>
          </p>
        )}
      </div>
      <div className="campus-field">
        <label htmlFor="topic-title" className="campus-field__label">
          Başlık
        </label>
        <input
          id="topic-title"
          className="campus-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          minLength={FORUM_LIMITS.titleMin}
          maxLength={FORUM_LIMITS.titleMax}
          required
          aria-describedby="topic-title-hint"
        />
        <div id="topic-title-hint" className="campus-field__hint">
          {title.trim().length}/{FORUM_LIMITS.titleMax} karakter
        </div>
      </div>
      <div className="campus-field">
        <label htmlFor="topic-body" className="campus-field__label">
          Konu metni
        </label>
        <textarea
          id="topic-body"
          className="campus-input forum-textarea"
          rows={8}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          minLength={FORUM_LIMITS.topicBodyMin}
          maxLength={FORUM_LIMITS.topicBodyMax}
          required
          aria-describedby="topic-body-hint"
        />
        <div id="topic-body-hint" className="campus-field__hint">
          {body.trim().length}/{FORUM_LIMITS.topicBodyMax} karakter. Düz metin; bağlantılar tıklanabilir olmaz.
        </div>
      </div>
      {privacy && (
        <p role="status" className="forum-note">
          E-posta veya telefon gibi kişisel bilgiler paylaşmak istediğinden emin ol. Materyal paylaşmak için İlan paylaş bölümünü kullan.
        </p>
      )}
      <div className="forum-form__actions">
        <button type="submit" disabled={busy || categories.length === 0} className="campus-button campus-button--primary campus-button--md">
          {busy ? 'Gönderiliyor…' : 'Onaya gönder'}
        </button>
      </div>
    </form>
  );
}
