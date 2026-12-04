import {api} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {listOwnListings} from '@/features/listings/service';
export function GET(r:Request){return api(async()=>listOwnListings(await requireActor(),Object.fromEntries(new URL(r.url).searchParams)));}
