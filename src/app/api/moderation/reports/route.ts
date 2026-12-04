import {api} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {listReports} from '@/features/moderation/service';
export function GET(){return api(async()=>listReports(await requireActor()));}
