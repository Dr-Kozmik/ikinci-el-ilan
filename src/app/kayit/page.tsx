import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui';
import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';

export const metadata: Metadata = { title: 'Kayıt ol' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; returnTo?: string }> }) {
  const params = await searchParams;
  const next = safeReturnPath(params.next ?? params.returnTo);
  return <AccountFrame title="Kampüse kayıt ol">
    <p className="text-[var(--muted)]">
      Şifre yok. Öğrenci e-postana 6 haneli bir doğrulama kodu göndeririz; kodu girince hesabın hazır olur.
    </p>
    <LoginForm signup next={next} />
    <p className="text-sm text-[var(--muted)]">Zaten üye misin?</p>
    <ButtonLink variant="ghost" href={'/giris?next=' + encodeURIComponent(next)}>Giriş yap</ButtonLink>
  </AccountFrame>;
}
