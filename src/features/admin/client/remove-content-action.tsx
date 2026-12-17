'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { RemoveContentResultDTO, RemoveContentTargetValue } from '@/features/admin/moderation-contracts';
import { request } from '@/features/client/api';

const REASON_MIN = 10;
const REASON_MAX = 500;

export function RemoveContentAction({
  target,
  id,
  label = 'Yayından kaldır',
}: {
  target: RemoveContentTargetValue;
  id: string;
  label?: string;
}) {
  const router = useRouter();
  const fieldId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const trimmed = reason.trim();
  const length = trimmed.length;
  const invalid = length > 0 && (length < REASON_MIN || length > REASON_MAX);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (length < REASON_MIN) {
      setMessage({ kind: 'error', text: `Kaldırma gerekçesi en az ${REASON_MIN} karakter olmalı.` });
      return;
    }
    if (length > REASON_MAX) {
      setMessage({ kind: 'error', text: `Kaldırma gerekçesi en fazla ${REASON_MAX} karakter olabilir.` });
      return;
    }

    setBusy(true);
    try {
      await request<RemoveContentResultDTO>('/api/admin/moderation/remove', {
        method: 'POST',
        body: JSON.stringify({ target, id, reason: trimmed }),
      });
      setReason('');
      setMessage({ kind: 'ok', text: 'İçerik yayından kaldırıldı.' });
      router.refresh();
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'İşlem başarısız.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="adm-details">
      <summary>{label}</summary>
      <form className="adm-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="campus-field">
          <label className="campus-field__label" htmlFor={fieldId}>
            Kaldırma gerekçesi (kullanıcıya bildirilir)
          </label>
          <textarea
            id={fieldId}
            name="reason"
            required
            minLength={REASON_MIN}
            maxLength={REASON_MAX}
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={busy}
            className="campus-input adm-textarea"
          />
          <p className={invalid ? 'adm-char-count adm-char-count--invalid' : 'adm-char-count'}>
            {length} / {REASON_MAX} karakter (en az {REASON_MIN} karakter)
          </p>
        </div>
        <button type="submit" disabled={busy} className="adm-button-danger">
          {busy ? 'Kaldırılıyor…' : label}
        </button>
        {message && (
          <p
            role={message.kind === 'error' ? 'alert' : 'status'}
            className={message.kind === 'error' ? 'adm-msg adm-msg--error' : 'adm-msg'}
          >
            {message.text}
          </p>
        )}
      </form>
    </details>
  );
}
