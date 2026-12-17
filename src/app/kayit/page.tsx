import { AccountFrame } from '@/features/auth/frame';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/features/auth/policy';
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
 const params = await searchParams;
 return <AccountFrame title="Kampüs360’a üye ol"><LoginForm mode="register" next={safeReturnPath(params.next)} /></AccountFrame>;
}
