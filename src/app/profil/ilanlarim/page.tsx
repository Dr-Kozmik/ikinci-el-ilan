import type { Metadata } from 'next';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { AsyncState, PageContainer } from '@/components/ui';
import { MyListings } from '@/features/client/my-listings';
import { getVerifiedIdentity } from '@/lib/auth';
import { getOptionalActor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'İlanlarım',
};

export default async function ProfileMyListingsPage() {
  const identity = await getVerifiedIdentity();
  if (!identity) {
    redirect('/giris?next=' + encodeURIComponent('/profil/ilanlarim'));
  }

  const actor = await getOptionalActor();
  if (!actor) {
    redirect('/profil/olustur?next=' + encodeURIComponent('/profil/ilanlarim'));
  }

  return (
    <Suspense
      fallback={
        <PageContainer className="py-10">
          <AsyncState status="loading" title="İlanların yükleniyor…" />
        </PageContainer>
      }
    >
      <MyListings basePath="/profil/ilanlarim" />
    </Suspense>
  );
}
