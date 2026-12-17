import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { requireReadViewer } from '@/features/listings/guest-read';
import { createListing } from '@/features/listings/service';
import type { ListingSearchInput } from '@/features/search/contracts';
import { searchListings } from '@/features/search/service';

const LEGACY_IGNORED_SEARCH_PARAMS = new Set(['mode', 'min', 'max']);

function readListingSearchParams(url: string): ListingSearchInput {
  const params: Record<string, string> = {};
  for (const [key, value] of new URL(url).searchParams) {
    if (LEGACY_IGNORED_SEARCH_PARAMS.has(key) || value === '') continue;
    params[key] = value;
  }
  return params as ListingSearchInput;
}

export function GET(r: Request) {
  return api(async () => searchListings(await requireReadViewer(r), readListingSearchParams(r.url)));
}

export function POST(r: Request) {
  return api(async () => {
    checkOrigin(r);
    return createListing(await requireActor(), await jsonBody(r));
  });
}
