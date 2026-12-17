'use client';

import { Bell, BellOff, Pencil, Send, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ClientError, request } from '@/features/client/api';
import { FORUM_LIMITS, type ForumAttachmentDTO, type ForumTopicDTO } from '../contracts';
import { AttachmentGallery } from './attachment-gallery';
import {
  AttachmentPicker,
  uploadForumAttachmentWithProgress,
  type UploadProgressState,
} from './attachment-picker';
import { ReportButton } from './report-form';

function buildEditableAttachments(topic: ForumTopicDTO): ForumAttachmentDTO[] {
  const deletedIds = new Set(topic.pendingEdit?.deletedAttachmentIds ?? []);
  const byId = new Map<string, ForumAttachmentDTO>();

  for (const att of topic.attachments ?? []) {
    byId.set(att.id, {
      ...att,
      revisionState: deletedIds.has(att.id) ? 'PROPOSED_DELETE' : att.revisionState,
    });
  }

  for (const proposed of topic.pendingEdit?.proposedAttachments ?? []) {
    if (!byId.has(proposed.id)) {
      byId.set(proposed.id, {
        ...proposed,
        revisionState: proposed.revisionState ?? 'PROPOSED',
      });
    }
  }

  return Array.from(byId.values());
}

export function TopicActions({ topic }: { topic: ForumTopicDTO }) {
  const router = useRouter();
  const editFormRef = useRef<HTMLFormElement>(null);
  const isApproved = topic.moderationStatus === 'APPROVED';
  const isRejected = topic.moderationStatus === 'REJECTED';
  const isPending = topic.moderationStatus === 'PENDING';
  const initialTitle = isApproved && topic.pendingEdit ? topic.pendingEdit.title : (topic.title ?? '');
  const initialBody = isApproved && topic.pendingEdit ? topic.pendingEdit.body : (topic.body ?? '');

  const syncedAttachments = useMemo(() => buildEditableAttachments(topic), [topic]);

  const [following, setFollowing] = useState(topic.following);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [attachments, setAttachments] = useState<ForumAttachmentDTO[]>(syncedAttachments);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const writable = topic.status === 'OPEN' || topic.status === 'LOCKED';
  const canFollow = writable && isApproved;
  const canResubmit = isRejected && topic.status === 'OPEN' && topic.permissions.edit;

  const [syncedFrom, setSyncedFrom] = useState(syncedAttachments);
  if (syncedFrom !== syncedAttachments) {
    // Server data refreshed (router.refresh): adopt it without an effect round-trip.
    setSyncedFrom(syncedAttachments);
    setAttachments(syncedAttachments);
  }

  const activeAttachmentCount = attachments.filter((att) => att.revisionState !== 'PROPOSED_DELETE').length;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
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

  const resubmit = () =>
    run(async () => {
      await request<ForumTopicDTO>(`/api/forum/topics/${topic.id}/submit`, { method: 'POST' });
      setEditing(false);
      setNotice('Konun yeniden incelemeye gönderildi.');
      router.refresh();
    });

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const updated = await request<ForumTopicDTO>(`/api/forum/topics/${topic.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, body }),
      });
      setEditing(false);
      if (updated.moderationStatus === 'APPROVED' && updated.pendingEdit) {
        setTitle(updated.pendingEdit.title);
        setBody(updated.pendingEdit.body);
        setNotice('Düzenlemen yönetici onayı bekliyor. Onaylanana kadar konun mevcut haliyle yayında kalır.');
      } else if (updated.moderationStatus === 'PENDING') {
        setNotice('Değişikliklerin mevcut inceleme gönderimine kaydedildi.');
      } else if (updated.moderationStatus === 'REJECTED') {
        setNotice('Değişikliklerin kaydedildi. Hazır olduğunda yeniden onaya gönderebilirsin.');
      } else {
        setNotice('Konu güncellendi.');
      }
      router.refresh();
    });
  };

  const saveAndResubmit = () => {
    const form = editFormRef.current;
    if (form && !form.reportValidity()) return;
    void run(async () => {
      await request<ForumTopicDTO>(`/api/forum/topics/${topic.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, body }),
      });
      await request<ForumTopicDTO>(`/api/forum/topics/${topic.id}/submit`, { method: 'POST' });
      setEditing(false);
      setNotice('Değişikliklerin kaydedildi ve konun yeniden onaya gönderildi.');
      router.refresh();
    });
  };

  const remove = () =>
    run(async () => {
      await request(`/api/forum/topics/${topic.id}`, { method: 'DELETE' });
      router.push(`/forum/${topic.category.slug}`);
      router.refresh();
    });

  const uploadAttachments = (files: File[]) => {
    void run(async () => {
      let uploadedAny = false;
      try {
        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          setUploadProgress({
            currentIndex: i + 1,
            total: files.length,
            fileName: file.name,
            percent: 0,
          });
          const created = await uploadForumAttachmentWithProgress(
            `/api/forum/topics/${topic.id}/attachments`,
            file,
            (percent) => {
              setUploadProgress({
                currentIndex: i + 1,
                total: files.length,
                fileName: file.name,
                percent,
              });
            },
          );
          uploadedAny = true;
          setAttachments((current) =>
            current.some((item) => item.id === created.id) ? current : [...current, created],
          );
        }
      } finally {
        setUploadProgress(null);
        if (uploadedAny) {
          router.refresh();
        }
      }

      if (uploadedAny) {
        setNotice(
          isApproved
            ? 'Ek değişikliğin yönetici onayına gönderildi; mevcut hali yayında kalır.'
            : files.length > 1
              ? `${files.length} ek dosya yüklendi.`
              : 'Ek dosya yüklendi.',
        );
      }
    });
  };

  const removeAttachment = (attachmentId: string) => {
    void run(async () => {
      await request(`/api/forum/topics/${topic.id}/attachments/${attachmentId}`, {
        method: 'DELETE',
      });
      setAttachments((current) => {
        const target = current.find((item) => item.id === attachmentId);
        if (isApproved && target && target.revisionState !== 'PROPOSED') {
          return current.map((item) =>
            item.id === attachmentId ? { ...item, revisionState: 'PROPOSED_DELETE' } : item,
          );
        }
        return current.filter((item) => item.id !== attachmentId);
      });
      setNotice(
        isApproved
          ? 'Ek değişikliğin yönetici onayına gönderildi; mevcut hali yayında kalır.'
          : 'Ek dosya kaldırıldı.',
      );
      router.refresh();
    });
  };

  function toggleEdit() {
    setEditing((prev) => {
      const next = !prev;
      if (next) {
        setTitle(isApproved && topic.pendingEdit ? topic.pendingEdit.title : (topic.title ?? ''));
        setBody(isApproved && topic.pendingEdit ? topic.pendingEdit.body : (topic.body ?? ''));
        setAttachments(syncedAttachments);
        setError(null);
      }
      return next;
    });
  }

  return (
    <div className="forum-actions">
      <div className="forum-actions__row">
        {canFollow && (
          <button type="button" disabled={busy} aria-pressed={following} onClick={toggleFollow} className="campus-button campus-button--secondary campus-button--sm">
            {following ? <BellOff size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
            {following ? 'Takibi bırak' : 'Takip et'}
          </button>
        )}
        {canResubmit && (
          <button type="button" disabled={busy} onClick={resubmit} className="campus-button campus-button--primary campus-button--sm">
            <Send size={16} aria-hidden="true" />
            {busy ? 'Gönderiliyor…' : 'Yeniden onaya gönder'}
          </button>
        )}
        {topic.permissions.edit && (
          <button type="button" onClick={toggleEdit} aria-expanded={editing} className="campus-button campus-button--ghost campus-button--sm">
            <Pencil size={16} aria-hidden="true" />
            Düzenle
          </button>
        )}
        {topic.permissions.delete &&
          (confirmDelete ? (
            <>
              <button type="button" disabled={busy} onClick={remove} className="campus-button campus-button--navy campus-button--sm">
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
      {notice && (
        <p role="status" className="forum-note forum-note--ok">
          {notice}
        </p>
      )}
      {editing && (
        <form ref={editFormRef} onSubmit={save} className="forum-form">
          {isApproved && (
            <p className="forum-note">
              Önemli değişiklikler yönetici onayından sonra yayına yansır; o zamana kadar konun mevcut haliyle yayında kalır.
            </p>
          )}
          {isPending && (
            <p className="forum-note">Değişikliklerin mevcut inceleme gönderimini günceller.</p>
          )}
          {isRejected && (
            <p className="forum-note">
              Reddedilen konuları süre sınırı olmadan istediğin zaman düzenleyip yeniden onaya gönderebilirsin.
            </p>
          )}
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
            {isApproved && (
              <div className="campus-field__hint">Konu oluşturulduktan sonra {FORUM_LIMITS.editWindowMinutes} dakika içinde düzenlenebilir.</div>
            )}
          </div>
          <div className="forum-edit-attachments">
            {attachments.length > 0 && (
              <AttachmentGallery
                attachments={attachments}
                isGuest={false}
                returnPath={`/forum/konu/${topic.id}`}
                onRemove={removeAttachment}
                busy={busy}
                label="Mevcut konu ekleri"
                compact
              />
            )}
            <AttachmentPicker
              id={`edit-topic-attachments-${topic.id}`}
              files={[]}
              onChange={() => {}}
              existingCount={activeAttachmentCount}
              onDirectSelect={uploadAttachments}
              disabled={busy}
              uploadProgress={uploadProgress}
              label="Ek dosyalar"
              compact
            />
          </div>
          <div className="forum-form__actions">
            {isRejected ? (
              <>
                <button type="button" disabled={busy} onClick={saveAndResubmit} className="campus-button campus-button--primary campus-button--md">
                  <Send size={16} aria-hidden="true" />
                  {busy ? 'Gönderiliyor…' : 'Kaydet ve onaya gönder'}
                </button>
                <button type="submit" disabled={busy} className="campus-button campus-button--secondary campus-button--md">
                  Kaydet
                </button>
              </>
            ) : (
              <button type="submit" disabled={busy} className="campus-button campus-button--navy campus-button--md">
                {busy ? 'Kaydediliyor…' : 'Kaydet'}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className="campus-button campus-button--ghost campus-button--md">
              Vazgeç
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
