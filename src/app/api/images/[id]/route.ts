import {api} from '@/lib/http';
import {requireReadViewer} from '@/features/listings/guest-read';
import {RATE_LIMITS} from '@/lib/rate-limit';
import {getListingImage} from '@/features/listings/images';
export function GET(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{const f=await getListingImage(await requireReadViewer(r,RATE_LIMITS.guestImage),(await c.params).id);return new Response(f.body,{headers:{'Content-Type':f.mimeType,'Content-Length':String(f.sizeBytes),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});});}
