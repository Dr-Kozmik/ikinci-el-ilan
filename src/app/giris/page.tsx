import { ButtonLink } from '@/components/ui';
import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; returnTo?: string }> }) {
  const params = await searchParams;
  const next = safeReturnPath(params.next ?? params.returnTo);
  return <AccountFrame title="Kampüse giriş">
    <LoginForm next={next} />
    <p className="text-sm text-[var(--muted)]">Hesabın yok mu?</p>
    <ButtonLink variant="ghost" href={'/kayit?next=' + encodeURIComponent(next)}>Kayıt ol</ButtonLink>
  </AccountFrame>;
}
