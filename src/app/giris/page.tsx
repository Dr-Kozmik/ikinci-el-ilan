import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; returnTo?: string; reset?: string }> }) {
  const params = await searchParams;
  return <AccountFrame title="Kampüse giriş">{params.reset === '1' && <p role="status">Şifren yenilendi. Yeni şifrenle giriş yapabilirsin.</p>}<LoginForm next={safeReturnPath(params.next ?? params.returnTo)} /></AccountFrame>;
}
