import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {requireReadViewer} from '@/features/listings/guest-read';
import {getListing,updateListing,deleteListing} from '@/features/listings/service';
type C={params:Promise<{id:string}>};
export function GET(r:Request,c:C){return api(async()=>getListing(await requireReadViewer(r),(await c.params).id));}
export function PATCH(r:Request,c:C){return api(async()=>{checkOrigin(r);return updateListing(await requireActor(),(await c.params).id,await jsonBody(r));});}
export function DELETE(r:Request,c:C){return api(async()=>{checkOrigin(r);return deleteListing(await requireActor(),(await c.params).id);});}
