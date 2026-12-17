import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountFrame } from '@/features/auth/frame';
import { safeReturnPath } from '@/features/auth/policy';
import { ProfileOnboardingForm } from '@/features/client/profile';
import { getDepartments, getProfile } from '@/features/profiles/service';
import { PasswordSetup } from '@/features/auth/password-setup';
import { getVerifiedIdentity, hasPassword } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Profilini oluştur',
};

export default async function CreateProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; returnTo?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeReturnPath(params.next ?? params.returnTo);

  const identity = await getVerifiedIdentity();
  if (!identity) {
    redirect('/giris?next=' + encodeURIComponent(nextPath));
  }

  const profile = await getProfile();
  const passwordReady = await hasPassword(identity.userId);
  if (profile && passwordReady) {
    redirect(nextPath);
  }

  if (profile) return <AccountFrame title="Şifreni oluştur"><PasswordSetup next={nextPath} /></AccountFrame>;
  const departments = await getDepartments();

  return (
    <AccountFrame title="Kampüs profilini oluştur">
      <p className="text-sm text-[var(--muted)]">
        İlan yayınlamak ve kampüs içi mesajlaşmak için profilini oluştur. Adın gizli kalır, bir avatar seçersin.
      </p>
      <ProfileOnboardingForm departments={departments} nextPath={nextPath} needsPassword={!passwordReady} />
    </AccountFrame>
  );
}
