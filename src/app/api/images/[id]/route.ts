import {api} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {getListingImage} from '@/features/listings/images';
export function GET(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{const f=await getListingImage(await requireActor(),(await c.params).id);return new Response(new Uint8Array(f.body),{headers:{'Content-Type':f.mimeType,'Content-Length':String(f.sizeBytes),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});});}
