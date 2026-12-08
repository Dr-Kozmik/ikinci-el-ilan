import type { Metadata } from 'next';
import { ListingDetail } from '@/features/client/listing-detail';
import { getListing } from '@/features/listings/service';
import { marketplaceIdSchema } from '@/features/listings/contracts';
import { getViewerKind } from '@/lib/campus-page';
import { getOptionalViewer } from '@/lib/viewer';

type Params = { params: Promise<{ id: string }> };

/**
 * Listings are readable by guests (ADR-012). The title is resolved for whoever may see the listing
 * (getListing enforces campus + visibility, a guest only sees ACTIVE listings); otherwise the generic title. Never indexed.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const parsed = marketplaceIdSchema.safeParse((await params).id);
  if (!parsed.success) return { title: 'İlan' };
  try {
    const viewer = await getOptionalViewer();
    if (!viewer) return { title: 'İlan' };
    const listing = await getListing(viewer, parsed.data);
    return {
      title: listing.title,
      description: listing.description.slice(0, 160) || undefined,
      robots: { index: false, follow: false },
    };
  } catch {
    return { title: 'İlan' };
  }
}

export default async function ListingPage({ params }: Params) {
  const { id } = await params;
  return <ListingDetail id={id} viewerKind={await getViewerKind()} />;
}
