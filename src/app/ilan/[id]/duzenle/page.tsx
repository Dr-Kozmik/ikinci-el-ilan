import {ListingEditor} from '@/features/client/listing-editor';
export default async function Page({params}:{params:Promise<{id:string}>}){return <ListingEditor id={(await params).id}/>;}
