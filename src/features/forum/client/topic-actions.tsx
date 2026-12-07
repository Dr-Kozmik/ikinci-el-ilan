'use client';

import { Bell, BellOff, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ClientError, request } from '@/features/client/api';
import { FORUM_LIMITS, type ForumTopicDTO } from '../contracts';
import { ReportButton } from './report-form';

export function TopicActions({ topic }: { topic: ForumTopicDTO }) {
  const router = useRouter();
  const [following, setFollowing] = useState(topic.following);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(topic.title ?? '');
  const [body, setBody] = useState(topic.body ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const writable = topic.status === 'OPEN' || topic.status === 'LOCKED';

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof ClientError ? e.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  const toggleFollow = () =>
    run(async () => {
      await request(`/api/forum/topics/${topic.id}/follow`, { method: following ? 'DELETE' : 'PUT' });
      setFollowing(!following);
    });

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await request(`/api/forum/topics/${topic.id}`, { method: 'PATCH', body: JSON.stringify({ title, body }) });
      setEditing(false);
      router.refresh();
    });
  };

  const remove = () =>
    run(async () => {
      await request(`/api/forum/topics/${topic.id}`, { method: 'DELETE' });
      router.push(`/forum/${topic.category.slug}`);
      router.refresh();
    });

  return (
    <div className="forum-actions">
      <div className="forum-actions__row">
        {writable && (
          <button type="button" disabled={busy} aria-pressed={following} onClick={toggleFollow} className="campus-button campus-button--secondary campus-button--sm">
            {following ? <BellOff size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
            {following ? 'Takibi bırak' : 'Takip et'}
          </button>
        )}
        {topic.permissions.edit && (
          <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className="campus-button campus-button--ghost campus-button--sm">
            <Pencil size={16} aria-hidden="true" />
            Düzenle
          </button>
        )}
        {topic.permissions.delete &&
          (confirmDelete ? (
            <>
              <button type="button" disabled={busy} onClick={remove} className="campus-button campus-button--forest campus-button--sm">
                Evet, sil
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="campus-button campus-button--ghost campus-button--sm">
                Vazgeç
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="campus-button campus-button--ghost campus-button--sm">
              <Trash2 size={16} aria-hidden="true" />
              Sil
            </button>
          ))}
        {topic.permissions.report && <ReportButton target={{ topicId: topic.id }} />}
      </div>
      {error && (
        <p role="alert" className="forum-note forum-note--error">
          {error}
        </p>
      )}
      {editing && (
        <form onSubmit={save} className="forum-form">
          <div className="campus-field">
            <label htmlFor="edit-title" className="campus-field__label">
              Başlık
            </label>
            <input id="edit-title" className="campus-input" value={title} onChange={(e) => setTitle(e.target.value)} minLength={FORUM_LIMITS.titleMin} maxLength={FORUM_LIMITS.titleMax} required />
          </div>
          <div className="campus-field">
            <label htmlFor="edit-body" className="campus-field__label">
              Konu metni
            </label>
            <textarea id="edit-body" className="campus-input forum-textarea" rows={6} value={body} onChange={(e) => setBody(e.target.value)} minLength={FORUM_LIMITS.topicBodyMin} maxLength={FORUM_LIMITS.topicBodyMax} required />
            <div className="campus-field__hint">Konu oluşturulduktan sonra {FORUM_LIMITS.editWindowMinutes} dakika içinde düzenlenebilir.</div>
          </div>
          <div className="forum-form__actions">
            <button type="submit" disabled={busy} className="campus-button campus-button--forest campus-button--md">
              Kaydet
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
