'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Trash2 } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import type { AccountDeletionRequestDTO } from '@/features/admin/contracts';
import { ClientError, request } from './api';
import { useResource } from './resource';

const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Privacy / account deletion request (KVKK). The request is reviewed by the admin team; nothing is deleted instantly. */
export function AccountDataCard() {
  const router = useRouter();
  const reasonId = useId();
  const { data, error, loading, refresh, setData } = useResource<{ request: AccountDeletionRequestDTO | null }>(
    '/api/me/deletion-request',
  );
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const current = data?.request ?? null;
  const pending = current?.status === 'OPEN';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure('');
    try {
      const result = await request<{ request: AccountDeletionRequestDTO }>('/api/me/deletion-request', {
        method: 'POST',
        body: JSON.stringify(reason.trim() ? { reason } : {}),
      });
      setData(result);
      setOpen(false);
      setReason('');
    } catch (problem) {
      if (problem instanceof ClientError && problem.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/ayarlar'));
        return;
      }
      if (problem instanceof ClientError && problem.code === 'DELETION_REQUEST_OPEN') await refresh();
      setFailure(problem instanceof ClientError ? problem.message : 'Talep gönderilemedi. Tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card role="region" className="grid gap-4" aria-labelledby="account-data-title">
      <div>
        <h2 id="account-data-title" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <Trash2 size={18} aria-hidden="true" className="text-[var(--forest)]" />
          Hesabım ve verilerim
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Hesabının ve verilerinin silinmesini isteyebilirsin. Talebin yönetim ekibi tarafından incelenir; onaylandığında
          profilin, ilanların ve mesajların kampüs platformundan kaldırılır. Silme işlemi geri alınamaz.
        </p>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error.message}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            Tekrar dene
          </Button>
        </div>
      ) : loading ? (
        <p role="status" className="text-sm text-[var(--muted)]">Talep durumu yükleniyor…</p>
      ) : pending && current ? (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-green-200 bg-[#eaf3cc] px-4 py-3 text-sm font-semibold text-[#233512]">
          <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            Silme talebin {dateFormat.format(new Date(current.createdAt))} tarihinde alındı ve incelemede. Sonuç bildirilene kadar
            hesabını kullanmaya devam edebilirsin.
          </span>
        </p>
      ) : (
        <>
          {current && (
            <p role="status" className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
              {current.status === 'DONE'
                ? 'Önceki silme talebin tamamlandı.'
                : 'Önceki silme talebin reddedildi. İstersen yeni bir talep oluşturabilirsin.'}
            </p>
          )}
          {failure && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {failure}
            </p>
          )}
          {open ? (
            <form onSubmit={submit} className="grid gap-3">
              <div className="campus-field">
                <label htmlFor={reasonId} className="campus-field__label">Nedeni (isteğe bağlı)</label>
                <textarea
                  id={reasonId}
                  name="reason"
                  className="campus-input"
                  rows={3}
                  maxLength={500}
                  autoFocus
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="secondary" disabled={busy}>
                  {busy ? 'Gönderiliyor…' : 'Silme talebini gönder'}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
                  Vazgeç
                </Button>
              </div>
            </form>
          ) : (
            <div>
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Hesabımı silme talebi oluştur
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
