'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useSearchParams,useRouter} from 'next/navigation';
import {Plus,SlidersHorizontal,X,BookOpen,ArrowRight} from 'lucide-react';
import {Button,ButtonLink,Input,PageContainer} from '@/components/ui';
import {ListingGrid,type ListingCardDTO} from '@/components/listing-card';
import {GuestLoginCta} from '@/components/guest-cta';
import {request} from './api';
import {useResource,ResourceError} from './resource';
type Results={items:ListingCardDTO[];nextCursor:string|null};
type Meta={courses:{id:string;name:string}[];departments:{id:string;name:string}[]};
export type ViewerKind='member'|'guest';
export function Marketplace({favorites=false,own=false,viewerKind='member'}:{favorites?:boolean;own?:boolean;viewerKind?:ViewerKind}){
 const guest=viewerKind==='guest';
 const params=useSearchParams();const router=useRouter();const [showFilters,setShowFilters]=useState(false);const [notice,setNotice]=useState('');
 const base=favorites?'/api/favorites':own?'/api/me/listings':'/api/listings';
 const {data,error,loading,refresh}=useResource<Results>(`${base}?${params.toString()}`);
 const {data:meta}=useResource<Meta>('/api/metadata');
 const [pagination,setPagination]=useState<{source:Results|null;extra:ListingCardDTO[];cursor:string|null}>({source:null,extra:[],cursor:null});
 const [more,setMore]=useState(false);
 const extra=pagination.source===data?pagination.extra:[];
 const cursor=pagination.source===data?pagination.cursor:(data?.nextCursor??null);
 async function favorite(id:string){const item=[...(data?.items??[]),...extra].find(i=>i.id===id);try{await request(`/api/favorites/${id}`,{method:'PUT',body:JSON.stringify({favorite:!item?.isFavorite})});await refresh();}catch(e){setNotice(e instanceof Error?e.message:'Kaydedilemedi.');}}
 function filter(form:FormData){const q=new URLSearchParams();for(const [k,v] of form)if(String(v))q.set(k,String(v));router.push(`/kesfet?${q}`);setShowFilters(false);}
 async function loadMore(){if(!cursor)return;setMore(true);try{const p=new URLSearchParams(params);p.set('cursor',cursor);const next=await request<Results>(`${base}?${p}`);setPagination({source:data,extra:[...extra,...next.items],cursor:next.nextCursor});}catch(e){setNotice(e instanceof Error?e.message:'Yüklenemedi.');}finally{setMore(false);}}
 return <PageContainer><section className="py-7 md:py-10"><div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold text-[var(--forest)]">AKDENİZ ÜNİVERSİTESİ · KİTAP PAYLAŞIMI</p><h1 className="mt-2 text-3xl md:text-4xl font-extrabold tracking-tight">{favorites?'Kaydettiklerin':own?'İlanlarım':params.get('q')?`“${params.get('q')}” için sonuçlar`:'Kampüste yeni bir sayfa.'}</h1><p className="mt-3 text-[var(--muted)]">{favorites?'Aklında kalan kitaplar, tek yerde.':own?'Kitaplarına yeni bir hikâye bul.':'İhtiyacın olan kitap, belki bir sonraki masada.'}</p></div>{own?<ButtonLink href="/ilan/yeni"><Plus size={18}/>İlan ver</ButtonLink>:!favorites?<Button variant="secondary" onClick={()=>setShowFilters(!showFilters)} aria-expanded={showFilters}><SlidersHorizontal size={18}/>Filtrele</Button>:null}</div>
 {!own&&!favorites&&<form action={filter} className={`${showFilters?'block':'hidden md:block'} rounded-xl bg-[var(--surface)] p-4 mb-7`}><div className="grid gap-3 md:grid-cols-4 lg:grid-cols-5"><Input name="q" label="Kitap veya ders" placeholder="Örn. termo 2" defaultValue={params.get('q')??''}/><label className="text-sm font-semibold">Bölüm<select name="department" className="campus-input mt-2 w-full" defaultValue={params.get('department')??''}><option value="">Tüm bölümler</option>{meta?.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label className="text-sm font-semibold">Durum<select name="condition" className="campus-input mt-2 w-full" defaultValue={params.get('condition')??''}><option value="">Tüm durumlar</option><option value="LIKE_NEW">Yeni gibi</option><option value="GOOD">İyi</option><option value="FAIR">Kullanılmış</option></select></label><label className="text-sm font-semibold">İlan türü<select name="mode" className="campus-input mt-2 w-full" defaultValue={params.get('mode')??''}><option value="">Tümü</option><option value="FREE">Karşılıksız</option><option value="SWAP">Takas</option></select></label><div className="flex items-end gap-2"><Button type="submit">Uygula</Button><Link href="/kesfet" aria-label="Filtreleri temizle" className="p-3"><X size={20}/></Link></div></div></form>}
 {own&&<nav className="flex flex-wrap gap-2 mb-6" aria-label="İlan durumları">{[['','Tümü'],['ACTIVE','Yayında'],['DRAFT','Taslak'],['RESERVED','Rezerve'],['SOLD','Teslim edildi'],['ARCHIVED','Arşiv']].map(([s,t])=><Link key={s} href={`/profil/ilanlarim${s?'?status='+s:''}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${params.get('status')===s||(!s&&!params.get('status'))?'bg-[var(--forest)] text-white':'bg-[var(--surface)]'}`}>{t}</Link>)}</nav>}
 {guest&&<GuestLoginCta next={`/kesfet${params.toString()?`?${params}`:''}`} className="mb-6">Kitapları inceleyebilirsin. Kitaba talip olmak, mesaj göndermek ve favorilemek için öğrenci e-postanla giriş yap.</GuestLoginCta>}
 {notice&&<p role="alert" className="mb-4 text-red-700">{notice}</p>}{error?<ResourceError error={error} retry={refresh}/>:loading?<div role="status" className="grid grid-cols-2 md:grid-cols-4 gap-4">{[1,2,3,4].map(i=><div key={i} className="h-72 rounded-xl bg-[var(--surface)] animate-pulse"/>)}<span className="sr-only">İlanlar yükleniyor</span></div>:data?.items.length?<><p className="mb-4 text-sm text-[var(--muted)]">{data.items.length+extra.length} ilan gösteriliyor</p><ListingGrid listings={[...data.items,...extra]} onFavoriteToggle={own||guest?undefined:favorite}/>{cursor&&<div className="mt-8 text-center"><Button variant="secondary" disabled={more} onClick={loadMore}>{more?'Yükleniyor…':'Daha fazla göster'}</Button></div>}</>:<div className="rounded-2xl bg-[var(--surface)] py-16 text-center"><BookOpen className="mx-auto mb-4 text-[var(--forest)]" size={36}/><h2 className="text-2xl font-bold">{favorites?'Henüz kaydettiğin ilan yok':own?'İlk ilanına yer açtık':'Bu aramada kitap bulamadık'}</h2><p className="my-4 text-[var(--muted)]">{own?'Bir fotoğrafla başla, ayrıntıları sonra ekle.':'Farklı bir kelime veya daha az filtre dene.'}</p><ButtonLink href={own?'/ilan/yeni':'/kesfet'}>{own?'İlan oluştur':'Tüm ilanları keşfet'}<ArrowRight size={18}/></ButtonLink></div>}
 </section></PageContainer>;
}
