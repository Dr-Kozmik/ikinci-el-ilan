import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RouteLoading } from '@/components/route-loading';
import { Marketplace } from '@/features/client/marketplace';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Favorilerim',
};

export default async function FavoritesPage() {
  await requireCampusPage('/kaydedilenler');
  return (
    <Suspense fallback={<RouteLoading title="Favoriler yükleniyor…" />}>
      <Marketplace favorites />
    </Suspense>
  );
}
