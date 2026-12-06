import { permanentRedirect } from 'next/navigation';
import { pathWithQuery } from '@/lib/campus-page';

/** `/profil/ilanlarim` is the canonical address (docs/ARCHITECTURE.md); this old path only forwards. */
export default async function MyListingsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  permanentRedirect(pathWithQuery('/profil/ilanlarim', await searchParams));
}
