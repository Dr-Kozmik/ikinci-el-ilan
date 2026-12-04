import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {deleteListingImage} from '@/features/listings/images';
export function DELETE(r:Request,c:{params:Promise<{id:string,imageId:string}>}){return api(async()=>{checkOrigin(r);const p=await c.params;return deleteListingImage(await requireActor(),p.id,p.imageId);});}
