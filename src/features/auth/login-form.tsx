'use client';
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button, ButtonLink, Input } from '@/components/ui';
import { ClientError, request } from '@/features/client/api';
import { campusEmail, password as passwordPolicy, RESEND_SECONDS } from './policy';

const noopSubscribe = () => () => {};
type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export function LoginForm({ mode = 'login', next }: { mode?: Mode; next: string }) {
  const router = useRouter();
  const verifying = mode === 'verify' || mode === 'reset';
  const reset = mode === 'forgot' || mode === 'reset';
  const prefix = reset ? 'kampus.reset' : 'kampus.register';
  const storedEmail = useSyncExternalStore(noopSubscribe, () => verifying ? sessionStorage.getItem(prefix + '.email') ?? '' : '', () => '');
  const storedRetry = useSyncExternalStore(noopSubscribe, () => Number(sessionStorage.getItem(prefix + '.retry')) || 0, () => 0);
  const [editedEmail, setEditedEmail] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seconds, setSeconds] = useState(0);
  const email = editedEmail ?? storedEmail;

  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil(((retryAt ?? storedRetry) - Date.now()) / 1000)));
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [retryAt, storedRetry]);

  function cooldown() {
    const until = Date.now() + RESEND_SECONDS * 1000;
    sessionStorage.setItem(prefix + '.retry', String(until)); setRetryAt(until);
  }

  async function submit(resend = false) {
    setError(''); setNotice('');
    const normalized = campusEmail.safeParse(email);
    if (!normalized.success) { setError('@ogr.akdeniz.edu.tr uzantılı öğrenci adresini gir.'); return; }
    if (!resend && (mode === 'login' || mode === 'reset') && !passwordPolicy.safeParse(password).success) {
      setError('Şifren 10–128 karakter arasında olmalı.'); return;
    }
    if (!resend && mode === 'reset' && password !== confirmation) { setError('Şifreler aynı olmalı.'); return; }
    setBusy(true);
    try {
      if (mode === 'login') {
        await request('/api/auth/sign-in/email', { method: 'POST', body: JSON.stringify({ email: normalized.data, password }) });
        router.replace('/profil/olustur?next=' + encodeURIComponent(next)); router.refresh();
      } else if (!verifying || resend) {
        await request(reset ? '/api/auth/email-otp/request-password-reset' : '/api/auth/email-otp/send-verification-otp', {
          method: 'POST', body: JSON.stringify(reset ? { email: normalized.data } : { email: normalized.data, type: 'sign-in' }),
        });
        sessionStorage.setItem(prefix + '.email', normalized.data); cooldown(); setCode('');
        if (verifying) setNotice('Adresin bu işlem için uygunsa yeni kod gönderildi. Son gelen kodu kullan; gereksiz klasörünü de kontrol et.');
        else router.push('/dogrula?purpose=' + (reset ? 'reset' : 'register') + '&next=' + encodeURIComponent(next));
      } else {
        await request(reset ? '/api/auth/email-otp/reset-password' : '/api/auth/sign-in/email-otp', {
          method: 'POST', body: JSON.stringify({ email: normalized.data, otp: code, ...(reset ? { password } : {}) }),
        });
        sessionStorage.removeItem(prefix + '.email'); sessionStorage.removeItem(prefix + '.retry');
        setPassword(''); setConfirmation('');
        router.replace(reset ? '/giris?reset=1&next=' + encodeURIComponent(next) : '/profil/olustur?next=' + encodeURIComponent(next));
        router.refresh();
      }
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 429) cooldown();
      setError(failure instanceof ClientError ? failure.message : 'Bağlantını kontrol edip tekrar dene.');
    } finally { setBusy(false); }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void submit(); }
  const suffix = '?next=' + encodeURIComponent(next);
  return <form onSubmit={onSubmit} className="grid gap-4">
    <p className="text-sm text-[var(--muted)]">{mode === 'login' ? 'Öğrenci e-postan ve şifrenle giriş yap. Her girişte e-posta kodu istemeyiz.'
      : reset ? 'Şifre yenileme kodunu e-postana gönderelim. Kod yalnızca bu işlemde kullanılır.'
      : 'Öğrenci e-postanı bir kez doğrula, ardından profilini ve şifreni oluştur.'}</p>
    <Input label="Üniversite e-postası" type="email" autoComplete="username" name="email" required value={email} onChange={e => setEditedEmail(e.target.value)} />
    {verifying && <div role="note" data-testid="junk-mail-note" className="grid gap-1 rounded-[var(--radius-control)] border-l-4 border-[var(--accent)] bg-[var(--surface)] p-3 text-sm">
      <strong>Kod gelmediyse Gereksiz (Junk) klasörüne bak.</strong>
      <span className="text-[var(--muted)]">Kampüs360 yeni bir sistem olduğu için Outlook kod e-postamızı henüz tanımayabilir ve Gereksiz klasörüne atabilir. Orada bulursan &ldquo;Gereksiz değil&rdquo; olarak işaretle; sonraki e-postalar gelen kutuna düşer.</span>
    </div>}
    {verifying && <Input label="6 haneli doğrulama kodu" autoComplete="one-time-code" inputMode="numeric" name="otp" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value)} hint="Kod 5 dakika geçerlidir." />}
    {(mode === 'login' || mode === 'reset') && <Input label={reset ? 'Yeni şifre' : 'Şifre'} type="password" name="password" autoComplete={reset ? 'new-password' : 'current-password'} minLength={10} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} hint={reset ? 'En az 10 karakter; uzun ve benzersiz bir şifre seç.' : undefined} />}
    {mode === 'reset' && <Input label="Yeni şifre tekrar" type="password" autoComplete="new-password" required value={confirmation} onChange={e => setConfirmation(e.target.value)} />}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Bekle…' : mode === 'login' ? 'Giriş yap' : mode === 'verify' ? 'E-postamı doğrula' : mode === 'reset' ? 'Şifremi yenile' : 'Kod gönder'}</Button>
    {verifying && <Button variant="secondary" disabled={busy || seconds > 0} onClick={() => void submit(true)}>{seconds > 0 ? 'Yeni kod için ' + seconds + ' sn' : 'Yeni kod gönder'}</Button>}
    <ButtonLink variant="ghost" href={(mode === 'login' ? '/kayit' : '/giris') + suffix}>{mode === 'login' ? 'Üye ol / ilk şifremi oluştur' : 'Şifreyle girişe dön'}</ButtonLink>
    {mode === 'login' && <ButtonLink variant="ghost" href={'/sifremi-unuttum' + suffix}>Şifremi unuttum</ButtonLink>}
    {verifying && <ButtonLink variant="ghost" href={(reset ? '/sifremi-unuttum' : '/kayit') + suffix}>Başka adres kullan</ButtonLink>}
  </form>;
}
