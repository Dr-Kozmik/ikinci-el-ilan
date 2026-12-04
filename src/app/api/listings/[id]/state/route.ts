import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {changeListingState} from '@/features/listings/service';
export function POST(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{checkOrigin(r);return changeListingState(await requireActor(),(await c.params).id,await jsonBody(r));});}
