import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; returnTo?: string }> }) {
  const params = await searchParams;
  return <AccountFrame title="E-postanı doğrula"><LoginForm verify next={safeReturnPath(params.next ?? params.returnTo)} /></AccountFrame>;
}
