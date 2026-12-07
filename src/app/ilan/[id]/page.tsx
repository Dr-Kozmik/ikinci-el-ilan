import type { Metadata } from 'next';
import { ListingDetail } from '@/features/client/listing-detail';
import { getListing } from '@/features/listings/service';
import { marketplaceIdSchema } from '@/features/listings/contracts';
import { requireCampusPage } from '@/lib/campus-page';
import { getOptionalActor } from '@/lib/permissions';

type Params = { params: Promise<{ id: string }> };

/**
 * Listings are member-only. The title is only resolved for a verified member who may see the listing
 * (getListing enforces campus + visibility); everyone else gets the generic title. Never indexed.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const parsed = marketplaceIdSchema.safeParse((await params).id);
  if (!parsed.success) return { title: 'İlan' };
  try {
    const actor = await getOptionalActor();
    if (!actor) return { title: 'İlan' };
    const listing = await getListing(actor, parsed.data);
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
  await requireCampusPage(`/ilan/${encodeURIComponent(id)}`);
  return <ListingDetail id={id} />;
}
