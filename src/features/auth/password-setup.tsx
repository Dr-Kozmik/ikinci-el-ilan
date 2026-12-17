'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input } from '@/components/ui';
import { ClientError, request } from '@/features/client/api';
import { password as passwordPolicy } from './policy';

export function PasswordSetup({ next }: { next: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!passwordPolicy.safeParse(password).success || password !== repeat) { setError('En az 10 karakterlik iki aynı şifre gir.'); return; }
    setBusy(true);
    try {
      await request('/api/auth/set-password', { method: 'POST', body: JSON.stringify({ newPassword: password }) });
      setPassword(''); setRepeat(''); router.replace(next); router.refresh();
    } catch (e) { setError(e instanceof ClientError ? e.message : 'Şifre kaydedilemedi. Tekrar dene.'); }
    finally { setBusy(false); }
  }
  return <form className="grid gap-4" onSubmit={submit}>
    <p>Öğrenci e-postan doğrulandı. Sonraki girişlerin için bir şifre oluştur; tekrar kod istemeyeceğiz.</p>
    <Input label="Şifre" type="password" autoComplete="new-password" minLength={10} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} />
    <Input label="Şifre tekrar" type="password" autoComplete="new-password" required value={repeat} onChange={e => setRepeat(e.target.value)} />
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy} type="submit">{busy ? 'Kaydediliyor…' : 'Şifremi oluştur ve devam et'}</Button>
  </form>;
}
