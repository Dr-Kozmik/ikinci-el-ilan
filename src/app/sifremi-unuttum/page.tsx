import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
 const params = await searchParams;
 return <AccountFrame title="Şifremi unuttum"><LoginForm mode="forgot" next={safeReturnPath(params.next)} /></AccountFrame>;
}
