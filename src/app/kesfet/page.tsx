import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RouteLoading } from '@/components/route-loading';
import { Marketplace } from '@/features/client/marketplace';
import { pathWithQuery, requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Keşfet',
  description: 'Kampüsündeki ikinci el ders kitaplarını keşfet.',
};

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCampusPage(pathWithQuery('/kesfet', await searchParams));
  return (
    <Suspense fallback={<RouteLoading title="Keşfet yükleniyor…" />}>
      <Marketplace />
    </Suspense>
  );
}
