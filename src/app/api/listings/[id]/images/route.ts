import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {uploadListingImage} from '@/features/listings/images';
import {AppError} from '@/lib/errors';
export function POST(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{checkOrigin(r);const a=await requireActor();if(Number(r.headers.get('content-length')??0)>12*1024*1024)throw new AppError('TOO_LARGE','Fotoğraf en fazla 10 MB olabilir.',413);const f=(await r.formData()).get('file');if(!(f instanceof Blob))throw new AppError('FILE_REQUIRED','Fotoğraf seç.',400);return uploadListingImage(a,(await c.params).id,f);});}
