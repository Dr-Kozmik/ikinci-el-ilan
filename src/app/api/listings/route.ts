import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {requireReadViewer} from '@/features/listings/guest-read';
import {searchListings} from '@/features/search/service';
import {createListing} from '@/features/listings/service';
export function GET(r:Request){return api(async()=>searchListings(await requireReadViewer(r),Object.fromEntries(new URL(r.url).searchParams)));}
export function POST(r:Request){return api(async()=>{checkOrigin(r);return createListing(await requireActor(),await jsonBody(r));});}
