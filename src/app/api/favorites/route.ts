import {api} from '@/lib/http';
import {requireActor} from '@/lib/permissions';
import {listFavorites} from '@/features/favorites/service';
export function GET(r:Request){return api(async()=>listFavorites(await requireActor(),Object.fromEntries(new URL(r.url).searchParams)));}
