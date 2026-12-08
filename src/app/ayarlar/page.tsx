import type { Metadata } from 'next';
import { LoginRequired } from '@/components/login-required';
import { redirect } from 'next/navigation';
import { SettingsWorkspace } from '@/features/client/settings';
import { getDepartments, getProfile } from '@/features/profiles/service';
import { getVerifiedIdentity } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ayarlar',
};

export default async function SettingsPage() {
  const identity = await getVerifiedIdentity();
  if (!identity) {
    return <LoginRequired title="Ayarların için giriş yap" path="/ayarlar" />;
  }

  const [profile, departments] = await Promise.all([getProfile(), getDepartments()]);
  if (!profile) {
    redirect('/profil/olustur?next=' + encodeURIComponent('/ayarlar'));
  }

  return <SettingsWorkspace initialProfile={profile} departments={departments} />;
}
