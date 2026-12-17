'use client';

import { Flag } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { ClientError, request } from '@/features/client/api';

type Target = { topicId: string } | { postId: string };

/** "Bildir" disclosure: posts `{topicId|postId, reason}` to POST /api/reports (Paket C owns the endpoint). */
export function ReportButton({ target, label = 'Bildir' }: { target: Target; label?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const panelId = useId();
  const fieldId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await request('/api/reports', { method: 'POST', body: JSON.stringify({ ...target, reason }) });
      setMessage({ kind: 'ok', text: 'Bildirimin moderatörlere iletildi. Teşekkürler.' });
      setReason('');
      setOpen(false);
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof ClientError ? error.message : 'Bildirim gönderilemedi.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="forum-report">
      <button
        type="button"
        className="campus-button campus-button--ghost campus-button--sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <Flag size={16} aria-hidden="true" />
        {label}
      </button>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`forum-note forum-note--${message.kind}`}>
          {message.text}
        </p>
      )}
      {open && (
        <form id={panelId} onSubmit={submit} className="forum-report__form">
          <div className="campus-field">
            <label htmlFor={fieldId} className="campus-field__label">
              Neden bildiriyorsun?
            </label>
            <textarea
              id={fieldId}
              className="campus-input forum-textarea"
              rows={3}
              minLength={10}
              maxLength={1000}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="campus-field__hint">
              En az 10 karakter. Topluluk kurallarına aykırı içerik ve kişisel iletişim paylaşımı moderatörler tarafından incelenir.
            </div>
          </div>
          <button type="submit" disabled={busy || reason.trim().length < 10} className="campus-button campus-button--secondary campus-button--md">
            {busy ? 'Gönderiliyor…' : 'Bildirimi gönder'}
          </button>
        </form>
      )}
    </div>
  );
}
