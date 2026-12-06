import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ProfileWorkspace } from '@/features/client/profile';
import { getDepartments, getProfile } from '@/features/profiles/service';
import { getVerifiedIdentity } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Profilim',
};

export default async function ProfilePage() {
  const identity = await getVerifiedIdentity();
  if (!identity) {
    redirect('/giris?next=' + encodeURIComponent('/profil'));
  }

  const [profile, departments] = await Promise.all([getProfile(), getDepartments()]);

  return (
    <ProfileWorkspace
      initialProfile={profile}
      departments={departments}
      userId={identity.userId}
      isModerator={identity.role === 'MODERATOR' || identity.role === 'ADMIN'}
    />
  );
}
