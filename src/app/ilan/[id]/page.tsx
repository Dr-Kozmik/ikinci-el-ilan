import {ListingDetail} from '@/features/client/listing-detail';
export default async function Page({params}:{params:Promise<{id:string}>}){return <ListingDetail id={(await params).id}/>;}
