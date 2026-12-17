'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ButtonLink, StatusBadge } from '@/components/ui';
import { ClientError, request } from '@/features/client/api';
import { FORUM_LIMITS, type ForumPostDTO, type ForumPostPageDTO } from '../contracts';
import { mentionsContactDetails, placeholderText } from '../policy';
import { formatDate } from '../format';
import { ReportButton } from './report-form';
import { AttachmentGallery } from './attachment-gallery';
import { AttachmentPicker, uploadForumAttachmentWithProgress, type UploadProgressState } from './attachment-picker';

function PostItem({ post, guest, onChanged }: { post: ForumPostDTO; guest: boolean; onChanged: (post: ForumPostDTO | { id: string; deleted: true }) => void }) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(post.body ?? '');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const updated = await request<ForumPostDTO>(`/api/forum/posts/${post.id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
      setEditing(false);
      onChanged(updated);
    });
  };

  const remove = () =>
    run(async () => {
      await request(`/api/forum/posts/${post.id}`, { method: 'DELETE' });
      onChanged({ id: post.id, deleted: true });
    });

  const readable = post.body !== null;
  return (
    <li id={`yanit-${post.id}`} className="forum-post">
      <div className="forum-post__head">
        <strong>{post.author?.displayName ?? 'Üye'}</strong>
        <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
        {post.edited && <span className="forum-post__edited">düzenlendi</span>}
        {post.state === 'HIDDEN' && readable && <StatusBadge label="Gizlendi" tone="negative" />}
        {post.state === 'DELETED' && readable && <StatusBadge label="Silindi" tone="neutral" />}
      </div>
      {readable ? (
        editing ? (
          <form onSubmit={save} className="forum-form">
            <div className="campus-field">
              <label htmlFor={`edit-${post.id}`} className="campus-field__label">
                Yanıtını düzenle
              </label>
              <textarea id={`edit-${post.id}`} className="campus-input forum-textarea" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={FORUM_LIMITS.postBodyMax} required />
            </div>
            <div className="forum-form__actions">
              <button type="submit" disabled={busy} className="campus-button campus-button--navy campus-button--sm">
                Kaydet
              </button>
              <button type="button" onClick={() => setEditing(false)} className="campus-button campus-button--ghost campus-button--sm">
                Vazgeç
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="forum-text">{post.body}</p>
            {(post.attachments?.length ?? 0) > 0 && (
              <AttachmentGallery attachments={post.attachments ?? []} isGuest={guest} label="Yanıt ekleri" compact />
            )}
          </>
        )
      ) : (
        <p className="forum-placeholder">{placeholderText(post.state, 'post')}</p>
      )}
      {error && (
        <p role="alert" className="forum-note forum-note--error">
          {error}
        </p>
      )}
      {!guest && (
        <div className="forum-actions__row">
          {post.permissions.edit && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="campus-button campus-button--ghost campus-button--sm">
              <Pencil size={16} aria-hidden="true" />
              Düzenle
            </button>
          )}
          {post.permissions.delete &&
            (confirm ? (
              <>
                <button type="button" disabled={busy} onClick={remove} className="campus-button campus-button--navy campus-button--sm">
                  Evet, sil
                </button>
                <button type="button" onClick={() => setConfirm(false)} className="campus-button campus-button--ghost campus-button--sm">
                  Vazgeç
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="campus-button campus-button--ghost campus-button--sm">
                <Trash2 size={16} aria-hidden="true" />
                Sil
              </button>
            ))}
          {post.permissions.report && <ReportButton target={{ postId: post.id }} />}
        </div>
      )}
    </li>
  );
}

export function TopicThread({
  topicId,
  initial,
  canReply,
  replyHint,
  viewerKind = 'member',
  loginHref,
}: {
  topicId: string;
  initial: ForumPostPageDTO;
  /** Server-provided: guests (signed out) get a read-only thread with a sign-in call to action. */
  viewerKind?: 'member' | 'guest';
  loginHref?: string;
  canReply: boolean;
  replyHint?: string;
}) {
  const guest = viewerKind === 'guest';
  const [posts, setPosts] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [replyProgress, setReplyProgress] = useState<UploadProgressState | null>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);

  const loadMore = useCallback(
    async (from: string | null, limit: number = FORUM_LIMITS.pageDefault) => {
      if (!from) return null;
      const page = await request<ForumPostPageDTO>(
        `/api/forum/topics/${topicId}/posts?cursor=${encodeURIComponent(from)}&limit=${limit}`,
      );
      setPosts((current) => [...current, ...page.items.filter((item) => !current.some((c) => c.id === item.id))]);
      setCursor(page.nextCursor);
      return page.nextCursor;
    },
    [topicId],
  );

  async function onMore() {
    setLoading(true);
    setLoadError(null);
    try {
      await loadMore(cursor);
    } catch (e) {
      setLoadError(e instanceof ClientError ? e.message : 'Yanıtlar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }

  // Deep link (#yanit-<id>) to a reply that is not on the first page: keep loading until it appears.
  useEffect(() => {
    const target = window.location.hash;
    if (!target.startsWith('#yanit-')) return;
    let cancelled = false;
    (async () => {
      let next = initial.nextCursor;
      for (let i = 0; i < 20 && next && !cancelled && !document.querySelector(target); i += 1) {
        next = await loadMore(next, FORUM_LIMITS.pageMax).catch(() => null);
      }
      requestAnimationFrame(() => document.querySelector(target)?.scrollIntoView({ block: 'center' }));
    })();
    return () => {
      cancelled = true;
    };
  }, [initial.nextCursor, loadMore]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setReplyError(null);
    try {
      let created = await request<ForumPostDTO>(`/api/forum/topics/${topicId}/posts`, {
        method: 'POST',
        body: JSON.stringify({ body: reply }),
      });
      const failed: string[] = [];
      const files = [...replyFiles];
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const update = (percent: number) => setReplyProgress({ currentIndex: i + 1, total: files.length, fileName: file.name, percent });
        update(0);
        try {
          const attachment = await uploadForumAttachmentWithProgress(`/api/forum/posts/${created.id}/attachments`, file, update);
          created = { ...created, attachments: [...(created.attachments ?? []), attachment] };
        } catch (e) {
          failed.push(`${file.name}: ${e instanceof ClientError ? e.message : 'yüklenemedi'}`);
        }
      }
      setReplyProgress(null);
      setReplyFiles([]);
      if (failed.length > 0) setReplyError(`Yanıtın gönderildi ancak bazı ekler yüklenemedi. ${failed.join(' · ')}`);
      // Replies are ordered oldest first: load whatever is still missing, then make sure ours is shown.
      let next = cursor;
      for (let i = 0; i < 20 && next; i += 1) next = await loadMore(next, FORUM_LIMITS.pageMax);
      setPosts((current) => (current.some((p) => p.id === created.id) ? current : [...current, created]));
      setReply('');
    } catch (e) {
      setReplyError(e instanceof ClientError ? e.message : 'Yanıt gönderilemedi.');
    } finally {
      setSending(false);
    }
  }

  function changed(update: ForumPostDTO | { id: string; deleted: true }) {
    setPosts((current) =>
      current.map((post) => {
        if (post.id !== update.id) return post;
        if ('deleted' in update) {
          return { ...post, state: 'DELETED' as const, body: null, author: null, permissions: { ...post.permissions, edit: false, delete: false, report: false } };
        }
        return update;
      }),
    );
  }

  return (
    <section aria-labelledby="forum-replies" className="forum-thread">
      <h2 id="forum-replies" className="forum-section-title">
        Yanıtlar ({posts.length}{cursor ? '+' : ''})
      </h2>
      {posts.length === 0 ? (
        <p className="forum-empty-line">{guest ? 'Henüz yanıt yok.' : 'Henüz yanıt yok. İlk yanıtı sen yaz.'}</p>
      ) : (
        <ol className="forum-post-list">
          {posts.map((post) => (
            <PostItem key={post.id} post={post} guest={guest} onChanged={changed} />
          ))}
        </ol>
      )}
      {loadError && (
        <p role="alert" className="forum-note forum-note--error">
          {loadError}
        </p>
      )}
      {cursor && (
        <div className="forum-pagination">
          <button type="button" disabled={loading} onClick={onMore} className="campus-button campus-button--secondary campus-button--md">
            {loading ? 'Yükleniyor…' : 'Daha fazla yanıt göster'}
          </button>
        </div>
      )}
      {guest ? (
        canReply && loginHref ? (
          <div className="forum-guest-cta forum-reply">
            <ButtonLink href={loginHref} rel="nofollow">
              Cevap yazmak için giriş yap
            </ButtonLink>
          </div>
        ) : (
          replyHint && <p className="forum-note">{replyHint}</p>
        )
      ) : canReply ? (
        <form onSubmit={send} className="forum-form forum-reply">
          <div className="campus-field">
            <label htmlFor="forum-reply" className="campus-field__label">
              Yanıtın
            </label>
            <textarea
              ref={replyRef}
              id="forum-reply"
              className="campus-input forum-textarea"
              rows={4}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              maxLength={FORUM_LIMITS.postBodyMax}
              required
              aria-describedby="forum-reply-hint"
            />
            <div id="forum-reply-hint" className="campus-field__hint">
              {reply.trim().length}/{FORUM_LIMITS.postBodyMax} karakter. Düz metin.
            </div>
          </div>
          <AttachmentPicker
            id="forum-reply-attachments"
            files={replyFiles}
            onChange={setReplyFiles}
            disabled={sending}
            uploadProgress={replyProgress}
            label="Ek (isteğe bağlı)"
            compact
          />
          {mentionsContactDetails(reply) && (
            <p role="status" className="forum-note">
              E-posta veya telefon gibi kişisel bilgileri herkese açık yazmak istediğinden emin ol.
            </p>
          )}
          {replyError && (
            <p role="alert" className="forum-note forum-note--error">
              {replyError}
            </p>
          )}
          <div className="forum-form__actions">
            <button type="submit" disabled={sending || reply.trim().length === 0} className="campus-button campus-button--primary campus-button--md">
              {sending ? 'Gönderiliyor…' : 'Yanıtla'}
            </button>
          </div>
        </form>
      ) : (
        replyHint && <p className="forum-note">{replyHint}</p>
      )}
    </section>
  );
}
