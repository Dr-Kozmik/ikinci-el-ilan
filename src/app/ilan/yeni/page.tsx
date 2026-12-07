import type { Metadata } from 'next';
import { ListingEditor } from '@/features/client/listing-editor';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'İlan ver',
};

export default async function NewListingPage() {
  await requireCampusPage('/ilan/yeni');
  return <ListingEditor />;
}
