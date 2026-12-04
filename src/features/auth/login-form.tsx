'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button, ButtonLink, Input } from '@/components/ui';
import { ClientError, request } from '@/features/client/api';
import { campusEmail, RESEND_SECONDS } from './policy';

const sendPath = '/api/auth/email-otp/send-verification-otp';
const emailKey = 'kampus.pendingEmail';
const retryKey = 'kampus.retryAt';

export function LoginForm({ verify = false, next }: { verify?: boolean; next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  useEffect(() => {
    if (verify) {
      setEmail(sessionStorage.getItem(emailKey) ?? '');
      setRetryAt(Number(sessionStorage.getItem(retryKey)) || 0);
    }
  }, [verify]);
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  function cooldown() {
    const until = Date.now() + RESEND_SECONDS * 1000;
    sessionStorage.setItem(retryKey, String(until));
    setRetryAt(until);
  }

  async function submit(send: boolean) {
    setError(''); setNotice('');
    const normalized = campusEmail.safeParse(email);
    if (!normalized.success) { setError('@ogr.akdeniz.edu.tr uzantılı üniversite adresini gir.'); return; }
    setBusy(true);
    try {
      if (send) {
        await request(sendPath, { method: 'POST', body: JSON.stringify({ email: normalized.data, type: 'sign-in' }) });
        sessionStorage.setItem(emailKey, normalized.data);
        cooldown();
        setCode('');
        if (verify) setNotice('Yeni kod gönderildi. Son gelen kodu kullan.');
        else router.push('/dogrula?next=' + encodeURIComponent(next));
      } else {
        await request('/api/auth/sign-in/email-otp', { method: 'POST', body: JSON.stringify({ email: normalized.data, otp: code }) });
        sessionStorage.removeItem(emailKey); sessionStorage.removeItem(retryKey);
        // This server page distinguishes returning members from first-time onboarding.
        router.replace('/profil/olustur?next=' + encodeURIComponent(next));
        router.refresh();
      }
    } catch (failure) {
      if (send && failure instanceof ClientError && failure.status === 429) cooldown();
      setError(failure instanceof ClientError ? failure.message : 'Bağlantını kontrol edip tekrar dene.');
    } finally { setBusy(false); }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(!verify);
  }

  return <form onSubmit={onSubmit} className="grid gap-4">
    <Input label="Üniversite e-postası" type="email" autoComplete="email" name="email" required
      hint={verify ? undefined : 'Akdeniz Üniversitesi öğrenci adresini kullan.'}
      value={email} onChange={event => setEmail(event.target.value)} />
    {verify && <Input label="6 haneli giriş kodu" autoComplete="one-time-code" inputMode="numeric" name="otp"
      pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)}
      hint="E-postandaki kod 5 dakika geçerlidir." />}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Bekle…' : verify ? 'Giriş yap' : 'Kod gönder'}</Button>
    {verify && <>
      <Button variant="secondary" disabled={busy || seconds > 0} onClick={() => void submit(true)}>
        {seconds > 0 ? 'Yeni kod için ' + seconds + ' sn' : 'Yeni kod gönder'}
      </Button>
      <ButtonLink variant="ghost" href={'/giris?next=' + encodeURIComponent(next)}>Başka adres kullan</ButtonLink>
    </>}
  </form>;
}
