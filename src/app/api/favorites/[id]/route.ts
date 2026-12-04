import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {setFavorite} from '@/features/favorites/service';
import {z} from 'zod';
export function PUT(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{checkOrigin(r);const body=z.object({favorite:z.boolean()}).parse(await jsonBody(r));return setFavorite(await requireActor(),(await c.params).id,body.favorite);});}
