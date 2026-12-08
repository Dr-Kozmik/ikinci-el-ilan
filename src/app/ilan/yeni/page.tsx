import type { Metadata } from 'next';
import { ListingEditor } from '@/features/client/listing-editor';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'İlan ver',
};

export default async function NewListingPage() {
  if (!(await getCampusPageActor('/ilan/yeni'))) {
    return <LoginRequired title="İlan vermek için giriş yap" path={'/ilan/yeni'} />;
  }
  return <ListingEditor />;
}
