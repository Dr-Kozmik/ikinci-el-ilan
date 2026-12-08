import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {setBlock} from '@/features/moderation/service';
import {z} from 'zod';
export function PUT(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{checkOrigin(r);const actor=await requireActor();const v=z.object({blocked:z.boolean()}).parse(await jsonBody(r));return setBlock(actor,(await c.params).id,v.blocked);});}
export function DELETE(r:Request,c:{params:Promise<{id:string}>}){return api(async()=>{checkOrigin(r);return setBlock(await requireActor(),(await c.params).id,false);});}
