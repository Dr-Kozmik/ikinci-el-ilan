'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { request } from './api';
import { AvatarBadge } from './avatar';

export function ProfilePhotoEditor({ userId, avatar, photoId, photoStatus, onUpdated }: { userId: string; avatar: string; photoId?: string | null; photoStatus?: string; onUpdated?: (photoId: string | null, status?: string) => void }) {
  const router = useRouter();
  const [photo, setPhoto] = useState(photoId ? `/api/profiles/${userId}/photo?v=${photoId}` : null);
  const [status, setStatus] = useState(photoStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setError('Fotoğraf en fazla 8 MB olabilir.'); return; }
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.set('file', file);
      const result = await request<{ photoUrl: string; photoStatus: string }>('/api/profile/photo', { method: 'POST', body });
      setPhoto(result.photoUrl); setStatus(result.photoStatus); onUpdated?.(new URL(result.photoUrl, window.location.origin).searchParams.get('v'), result.photoStatus); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Fotoğraf yüklenemedi.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { await request('/api/profile/photo', { method: 'DELETE' }); setPhoto(null); setStatus(undefined); onUpdated?.(null); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Fotoğraf kaldırılamadı.'); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3" aria-label="Profil fotoğrafı">
    <h3 className="font-bold">Profil fotoğrafın</h3>
    <AvatarBadge value={avatar} photoUrl={photo} size="lg" />
    <label className="campus-field"><span className="campus-field__label">Fotoğraf yükle / değiştir (isteğe bağlı)</span>
      <input className="campus-input w-full" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void upload(file); }} />
    </label>
    <p className="text-xs text-[var(--muted)]">JPEG, PNG, WebP · en fazla 8 MB. Fotoğrafın onaylanınca kampüs üyelerine görünür. Fotoğraf yüklemezsen seçtiğin avatar kullanılır.</p>
    {photo && <p role="status">{status === 'APPROVED' ? 'Fotoğraf onaylandı.' : status === 'REJECTED' ? 'Fotoğraf onaylanmadı; yeni bir fotoğraf yükleyebilirsin.' : 'Fotoğrafın moderatör onayını bekliyor.'}</p>}
    {photo && <Button variant="secondary" disabled={busy} onClick={() => void remove()}>Fotoğrafı kaldır</Button>}
    {busy && <p role="status">Fotoğraf işleniyor…</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
