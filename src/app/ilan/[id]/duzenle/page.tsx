import type { Metadata } from 'next';
import { ListingEditor } from '@/features/client/listing-editor';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'İlanı düzenle',
};

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCampusPageActor(`/ilan/${encodeURIComponent(id)}/duzenle`))) {
    return <LoginRequired title="İlanı düzenlemek için giriş yap" path={`/ilan/${encodeURIComponent(id)}/duzenle`} />;
  }
  return <ListingEditor id={id} />;
}
