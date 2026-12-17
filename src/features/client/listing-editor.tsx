'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Camera,Check,Trash2,ArrowLeft,Upload} from 'lucide-react';
import {Button,ButtonLink,Input,PageContainer} from '@/components/ui';
import {request,ClientError} from './api';
import {maxListingImages,maxListingImageBytes} from '@/features/listings/contracts';
import {ResourceError} from './resource';
type Detail={id:string;title:string;description:string;condition:string;priceMode:string;courseId:string|null;status:string;isOwner:boolean;images:{id:string;imageUrl:string;order:number;moderationStatus?:'PENDING'|'APPROVED'|'REJECTED'}[]};
const REVIEW_LABEL={PENDING:'Onay bekliyor',APPROVED:'Onaylandı',REJECTED:'Reddedildi'} as const;
type Meta={courses:{id:string;name:string}[]};
export function ListingEditor({id:initialId}:{id?:string}){
 const router=useRouter();const [listing,setListing]=useState<Detail|null>(null);const [meta,setMeta]=useState<Meta|null>(null);const [error,setError]=useState('');const [fatal,setFatal]=useState<ClientError|null>(null);const [busy,setBusy]=useState(false);const [saved,setSaved]=useState('');const formRef=useRef<HTMLFormElement>(null);const [initializing,setInitializing]=useState(true);
 useEffect(()=>{let alive=true;async function load(){try{const m=await request<Meta>('/api/metadata');if(alive)setMeta(m);if(initialId){const d=await request<Detail>(`/api/listings/${initialId}`);if(!d.isOwner)throw new ClientError('Bu ilanı yalnızca sahibi düzenleyebilir.',403,'FORBIDDEN');if(alive)setListing(d);}}catch(e){if(alive)setFatal(e instanceof ClientError?e:new ClientError('Bağlantı kurulamadı.',0,'NETWORK'));}finally{if(alive)setInitializing(false);}}void load();return()=>{alive=false;};},[initialId]);
 async function ensureDraft(){if(listing)return listing;const d=await request<Detail>('/api/listings',{method:'POST',body:'{}'});setListing(d);window.history.replaceState(null,'',`/ilan/${d.id}/duzenle`);return d;}
 async function upload(files:File[]){
  if(!files.length||busy)return;
  if(files.length+(listing?.images.length??0)>maxListingImages){setError('İlana toplam en fazla 6 fotoğraf ekleyebilirsin. Daha az fotoğraf seç.');return;}
  if(files.some(file=>file.size>maxListingImageBytes)){setError('Her fotoğraf en fazla 8 MB olabilir.');return;}
  setBusy(true);setError('');setSaved('');let draft:Detail|null=null;let uploaded=0;
  try{draft=await ensureDraft();for(const file of files){const f=new FormData();f.set('file',file);await request(`/api/listings/${draft.id}/images`,{method:'POST',body:f});uploaded++;setSaved(`${uploaded} / ${files.length} fotoğraf kaydedildi.`);}setSaved(`${uploaded} fotoğraf taslağa kaydedildi. Fotoğraflar onaydan sonra görünür.`);}
  catch(e){setError((e instanceof Error?e.message:'Fotoğraf yüklenemedi.')+` ${uploaded} fotoğraf kaydedildi; taslağın korundu. Kalan fotoğrafları yeniden seçebilirsin.`);}
  finally{if(draft){try{setListing(await request<Detail>(`/api/listings/${draft.id}`));}catch{setError('Taslak kaydedildi fakat önizleme yenilenemedi. Sayfayı yenile.');}}setBusy(false);}
 }
 async function remove(imageId:string){if(!listing)return;setBusy(true);try{await request(`/api/listings/${listing.id}/images/${imageId}`,{method:'DELETE'});setListing(await request<Detail>(`/api/listings/${listing.id}`));}catch(e){setError(e instanceof Error?e.message:'Silinemedi.');}finally{setBusy(false);}}
 async function save(publish:boolean){if(!formRef.current)return;setBusy(true);setError('');setSaved('');try{const f=new FormData(formRef.current);const mode=f.get('priceMode')==='SWAP'?'SWAP':'FREE';const d=await ensureDraft();await request(`/api/listings/${d.id}`,{method:'PATCH',body:JSON.stringify({title:f.get('title'),description:f.get('description'),condition:f.get('condition'),priceMode:mode,courseId:f.get('courseId')||null})});if(publish){await request(`/api/listings/${d.id}/publish`,{method:'POST',body:'{}'});router.push(`/ilan/${d.id}`);}else{setListing(await request<Detail>(`/api/listings/${d.id}`));setSaved('Taslağın kaydedildi. İstediğin zaman devam edebilirsin.');}}catch(e){setError(e instanceof Error?e.message:'Kaydedilemedi.');}finally{setBusy(false);}}
 if(fatal)return <PageContainer><div className="py-8"><ResourceError error={fatal} retry={()=>window.location.reload()}/></div></PageContainer>;
 return <PageContainer size="content"><div className="py-8 md:py-12"><ButtonLink href="/profil/ilanlarim" variant="ghost"><ArrowLeft size={18}/>İlanlarım</ButtonLink><h1 className="mt-5 text-3xl font-extrabold">{initialId?'İlanını düzenle':'Bir fotoğrafla başla.'}</h1><p className="mt-2 mb-8 text-[var(--muted)]">Kitabın sende başladığı hikâyeye kampüste devam etsin.</p>{initializing?<p role="status">Taslak hazırlanıyor…</p>:<>
 <section className="mb-8">
  <h2 className="font-bold text-lg mb-3">1. Kitabının fotoğrafları ({listing?.images.length??0}/6)</h2>
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
   {listing?.images.map(i=>(
    <div key={i.id} className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[var(--surface)]">
     {/* The browser requests private image URLs with the viewer's session. */}
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={i.imageUrl} alt="Kitap fotoğrafı" className="h-full w-full object-cover"/>
     {i.moderationStatus&&<span className={`absolute left-2 top-2 rounded-full px-3 py-1 text-xs font-bold ${i.moderationStatus==='APPROVED'?'bg-[#eaf3cc] text-[#233512]':i.moderationStatus==='REJECTED'?'bg-red-100 text-red-800':'bg-white text-[var(--ink)]'}`}>{REVIEW_LABEL[i.moderationStatus]}</span>}
     <button disabled={busy} type="button" onClick={()=>remove(i.id)} aria-label="Fotoğrafı kaldır" className="absolute right-2 top-2 rounded-full bg-white p-3">
      <Trash2 size={18}/>
     </button>
    </div>
   ))}
   <label className="relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-[var(--surface)] text-center p-3">
    <Camera size={28}/>
    <span className="font-semibold">{busy?'Yükleniyor…':(listing?.images.length??0)>=maxListingImages?'6 fotoğraf sınırına ulaştın':'Birden fazla fotoğraf ekle'}</span>
    <span className="text-xs text-[var(--muted)]">JPEG, PNG, WebP · 8 MB · en fazla 6</span>
    <input type="file" aria-label="Kitap fotoğrafı yükle" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||(listing?.images.length??0)>=maxListingImages} onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value='';void upload(selected);}} className="absolute inset-0 opacity-0 cursor-pointer"/>
   </label>
  </div>
  <p className="mt-2 text-sm text-[var(--muted)]">Kişisel bilgi ve konum içermeyen, kendi çektiğin fotoğrafları kullan. Güvenlik için her fotoğraf önce moderatör onayından geçer; onaylanana kadar yalnızca sen görürsün.</p>
 </section>
 <form ref={formRef} onSubmit={e=>{e.preventDefault();void save(true);}} className="space-y-5"><h2 className="font-bold text-lg">2. Kitabı tanıtalım</h2><Input name="title" label="İlan başlığı" placeholder="Örn. Termodinamik II — Çengel" defaultValue={listing?.title??''} maxLength={120}/><div className="grid gap-4 sm:grid-cols-2"><label className="campus-field__label">Ders<select name="courseId" className="campus-input mt-2 w-full" defaultValue={listing?.courseId??''}><option value="">Ders seç (isteğe bağlı)</option>{meta?.courses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="campus-field__label">Kitabın durumu<select name="condition" className="campus-input mt-2 w-full" defaultValue={listing?.condition??'GOOD'}><option value="LIKE_NEW">Yeni gibi</option><option value="GOOD">İyi</option><option value="FAIR">Kullanılmış</option></select></label><fieldset className="sm:col-span-2"><legend className="campus-field__label">Nasıl vermek istiyorsun?</legend><div className="mt-2 grid gap-3 sm:grid-cols-2"><label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--forest)] has-[:checked]:bg-[#f3f8e4]"><input type="radio" name="priceMode" value="FREE" defaultChecked={listing?.priceMode!=='SWAP'} className="mt-1"/><span><span className="block font-bold">Karşılıksız</span><span className="text-sm text-[var(--muted)]">Kitabı ihtiyacı olan birine hediye et.</span></span></label><label className="flex cursor-pointer gap-3 rounded-xl border border-gray-200 p-4 has-[:checked]:border-[var(--forest)] has-[:checked]:bg-[#f3f8e4]"><input type="radio" name="priceMode" value="SWAP" defaultChecked={listing?.priceMode==='SWAP'} className="mt-1"/><span><span className="block font-bold">Takas</span><span className="text-sm text-[var(--muted)]">Karşılığında başka bir kitap iste.</span></span></label></div></fieldset></div><label className="campus-field__label block">Açıklama<textarea name="description" className="campus-input mt-2 min-h-36 w-full" placeholder="Baskı, notlar, yıpranma… Sonraki sahibinin bilmesi gerekenler." defaultValue={listing?.description??''} maxLength={3000}/></label><p className="text-sm text-[var(--muted)]">Kampüs360’ta fiyat yok: kitaplar karşılıksız ya da takasla el değiştirir. İhtiyacı olan kişi ilanına talip olur, sen birini seçersin; kampüste güvenli, ortak bir alanda buluşun.</p>{error&&<p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}{saved&&<p role="status" className="rounded-lg bg-green-50 p-4 text-green-900 flex gap-2"><Check size={20}/>{saved}</p>}<div className="flex flex-wrap gap-3 border-t border-gray-200 pt-5"><Button type="button" variant="secondary" disabled={busy} onClick={()=>save(false)}>Taslağı kaydet</Button><Button type="submit" disabled={busy}><Upload size={18}/>{busy?'Kaydediliyor…':listing?.status==='ACTIVE'?'Değişiklikleri yayınla':'Önizle ve yayınla'}</Button>{listing&&<ButtonLink href={`/ilan/${listing.id}`} variant="ghost">Önizleme</ButtonLink>}</div></form></>}</div></PageContainer>;
}
