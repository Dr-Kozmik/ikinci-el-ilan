import type { Metadata } from 'next';
import { ListingEditor } from '@/features/client/listing-editor';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'İlan paylaş',
};

export default async function NewListingPage() {
  if (!(await getCampusPageActor('/ilan/yeni'))) {
    return <LoginRequired title="İlan paylaşmak için giriş yap" path={'/ilan/yeni'} />;
  }
  return <ListingEditor />;
}
