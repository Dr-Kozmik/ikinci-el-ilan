import type { Metadata } from 'next';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { LoginRequired } from '@/components/login-required';
import { AsyncState, PageContainer } from '@/components/ui';
import { MyOffersWorkspace } from '@/features/client/my-offers';
import { getVerifiedIdentity } from '@/lib/auth';
import { getOptionalActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Taleplerim',
};

export default async function ProfileMyOffersPage() {
  const identity = await getVerifiedIdentity();
  if (!identity) {
    return <LoginRequired title="Taleplerin için giriş yap" path="/profil/talepler" />;
  }

  const actor = await getOptionalActor();
  if (!actor) {
    redirect('/profil/olustur?next=' + encodeURIComponent('/profil/talepler'));
  }

  return (
    <Suspense
      fallback={
        <PageContainer className="py-10">
          <AsyncState status="loading" title="Taleplerin yükleniyor…" />
        </PageContainer>
      }
    >
      <MyOffersWorkspace />
    </Suspense>
  );
}
