import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RouteLoading } from '@/components/route-loading';
import { Marketplace } from '@/features/client/marketplace';
import { getViewerKind } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Keşfet',
  description: 'Kampüsünde karşılıksız verilen ve takaslanan ders kitaplarını keşfet.',
};

/** Public read (ADR-012): guests browse the default campus, members see their own state. Layout keeps it noindex. */
export default async function ExplorePage() {
  const viewerKind = await getViewerKind();
  return (
    <Suspense fallback={<RouteLoading title="Keşfet yükleniyor…" />}>
      <Marketplace viewerKind={viewerKind} />
    </Suspense>
  );
}
