import type { Metadata } from 'next';
import { ListingEditor } from '@/features/client/listing-editor';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'İlanı düzenle',
};

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireCampusPage(`/ilan/${encodeURIComponent(id)}/duzenle`);
  return <ListingEditor id={id} />;
}
