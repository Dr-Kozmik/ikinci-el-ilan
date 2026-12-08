import {api} from '@/lib/http';
import {requireReadViewer} from '@/features/listings/guest-read';
import {getListingMetadata} from '@/features/listings/service';
export function GET(r:Request){return api(async()=>getListingMetadata(await requireReadViewer(r)));}
