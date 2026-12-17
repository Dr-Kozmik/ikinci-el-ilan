import type { Metadata } from 'next';
import type { ListingCardDTO as UiListingCardDTO } from '@/components/listing-card';
import type { ListingCardDTO as ServiceListingCardDTO } from '@/features/listings/contracts';
import { searchListings } from '@/features/search/service';
import { PublicLanding } from '@/features/ui/public-landing';
import { getOptionalViewer, isGuest } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Kampüs360 | Sende durmasın, geleceğe ulaşsın.',
    description:
      'Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları için karşılıksız kitap, ders notu, araç gereç ve dijital kaynak paylaşım platformu.',
    type: 'website',
    locale: 'tr_TR',
  },
};

function toUiListingCard(item: ServiceListingCardDTO, includeFavorite: boolean): UiListingCardDTO {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    materialType: item.materialType,
    status: item.status,
    condition: item.condition,
    courseName: item.courseName ?? null,
    departmentName: item.departmentName ?? null,
    imageUrl: item.imageUrl,
    fileKinds: item.fileKinds,
    publishedAt: item.publishedAt ?? null,
    ...(includeFavorite && item.isFavorite !== undefined ? { isFavorite: item.isFavorite } : {}),
  };
}

export default async function Page() {
  let viewerKind: 'member' | 'guest' = 'guest';
  let listings: UiListingCardDTO[] = [];

  try {
    const viewer = await getOptionalViewer();
    if (viewer) {
      const isMember = !isGuest(viewer);
      viewerKind = isMember ? 'member' : 'guest';
      const result = await searchListings(viewer, { limit: 8 });
      listings = result.items.map((item) => toUiListingCard(item, isMember));
    }
  } catch {
    listings = [];
  }

  return <PublicLanding listings={listings} viewerKind={viewerKind} />;
}
