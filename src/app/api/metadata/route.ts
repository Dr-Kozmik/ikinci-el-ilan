import {api} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {getListingMetadata} from '@/features/listings/service';
export function GET(){return api(async()=>getListingMetadata(await requireActor()));}
