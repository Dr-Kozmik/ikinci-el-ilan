import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RouteLoading } from '@/components/route-loading';
import { Marketplace } from '@/features/client/marketplace';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Favorilerim',
};

export default async function FavoritesPage() {
  if (!(await getCampusPageActor('/kaydedilenler'))) {
    return <LoginRequired title="Kaydettiğin ilanlar için giriş yap" path={'/kaydedilenler'} />;
  }
  return (
    <Suspense fallback={<RouteLoading title="Favoriler yükleniyor…" />}>
      <Marketplace favorites />
    </Suspense>
  );
}
