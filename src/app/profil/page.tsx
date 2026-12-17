import type { Metadata } from 'next';
import { LoginRequired } from '@/components/login-required';
import { ProfileWorkspace } from '@/features/client/profile';
import { listOwnTopics } from '@/features/forum/service';
import { getDepartments, getProfile } from '@/features/profiles/service';
import { getVerifiedIdentity } from '@/lib/auth';
import { getOptionalActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Profilim',
};

export default async function ProfilePage() {
  const identity = await getVerifiedIdentity();
  if (!identity) {
    return <LoginRequired title="Profilin için giriş yap" path="/profil" />;
  }

  const [profile, departments, actor] = await Promise.all([
    getProfile(),
    getDepartments(),
    getOptionalActor(),
  ]);
  const initialTopics = profile && actor ? (await listOwnTopics(actor)).items : [];

  return (
    <ProfileWorkspace
      initialProfile={profile}
      initialTopics={initialTopics}
      departments={departments}
      userId={identity.userId}
      isModerator={identity.role === 'MODERATOR' || identity.role === 'ADMIN'}
    />
  );
}
