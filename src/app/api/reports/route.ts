import {api,checkOrigin,jsonBody} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {createReport} from '@/features/moderation/service';
export function POST(r:Request){return api(async()=>{checkOrigin(r);return createReport(await requireActor(),await jsonBody(r));});}
