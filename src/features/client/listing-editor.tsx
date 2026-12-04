'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Camera,Check,Trash2,ArrowLeft,Upload} from 'lucide-react';
import {Button,ButtonLink,Input,PageContainer} from '@/components/ui';
import {request,ClientError} from './api';
import {ResourceError} from './resource';
type Detail={id:string;title:string;description:string;condition:string;priceMode:string;priceKurus:number;courseId:string|null;status:string;isOwner:boolean;images:{id:string;imageUrl:string;order:number}[]};
type Meta={courses:{id:string;name:string}[]};
export function ListingEditor({id:initialId}:{id?:string}){
 const router=useRouter();const [listing,setListing]=useState<Detail|null>(null);const [meta,setMeta]=useState<Meta|null>(null);const [error,setError]=useState('');const [fatal,setFatal]=useState<ClientError|null>(null);const [busy,setBusy]=useState(false);const [saved,setSaved]=useState('');const formRef=useRef<HTMLFormElement>(null);const [initializing,setInitializing]=useState(true);
 useEffect(()=>{let alive=true;async function load(){try{const m=await request<Meta>('/api/metadata');if(alive)setMeta(m);if(initialId){const d=await request<Detail>(`/api/listings/${initialId}`);if(!d.isOwner)throw new ClientError('Bu ilanı yalnızca sahibi düzenleyebilir.',403,'FORBIDDEN');if(alive)setListing(d);}}catch(e){if(alive)setFatal(e instanceof ClientError?e:new ClientError('Bağlantı kurulamadı.',0,'NETWORK'));}finally{if(alive)setInitializing(false);}}void load();return()=>{alive=false;};},[initialId]);
 async function ensureDraft(){if(listing)return listing;const d=await request<Detail>('/api/listings',{method:'POST',body:'{}'});setListing(d);window.history.replaceState(null,'',`/ilan/${d.id}/duzenle`);return d;}
 async function upload(files:File[]){if(!files.length)return;setBusy(true);setError('');try{const d=await ensureDraft();for(const file of files){const f=new FormData();f.set('file',file);await request(`/api/listings/${d.id}/images`,{method:'POST',body:f});}setListing(await request<Detail>(`/api/listings/${d.id}`));setSaved('Fotoğraflar taslağa kaydedildi.');}catch(e){setError(e instanceof Error?e.message:'Fotoğraf yüklenemedi. Taslağın korundu.');}finally{setBusy(false);}}
 async function remove(imageId:string){if(!listing)return;setBusy(true);try{await request(`/api/listings/${listing.id}/images/${imageId}`,{method:'DELETE'});setListing(await request<Detail>(`/api/listings/${listing.id}`));}catch(e){setError(e instanceof Error?e.message:'Silinemedi.');}finally{setBusy(false);}}
 async function save(publish:boolean){if(!formRef.current)return;setBusy(true);setError('');setSaved('');try{const f=new FormData(formRef.current);const mode=String(f.get('priceMode'));const numeric=Number(String(f.get('price')).replace(',','.'));if(!Number.isFinite(numeric)||numeric<0)throw new Error('Geçerli bir fiyat gir.');const d=await ensureDraft();await request(`/api/listings/${d.id}`,{method:'PATCH',body:JSON.stringify({title:f.get('title'),description:f.get('description'),condition:f.get('condition'),priceMode:mode,priceKurus:mode==='FREE'?0:Math.round(numeric*100),courseId:f.get('courseId')||null})});if(publish){await request(`/api/listings/${d.id}/publish`,{method:'POST',body:'{}'});router.push(`/ilan/${d.id}`);}else{setListing(await request<Detail>(`/api/listings/${d.id}`));setSaved('Taslağın kaydedildi. İstediğin zaman devam edebilirsin.');}}catch(e){setError(e instanceof Error?e.message:'Kaydedilemedi.');}finally{setBusy(false);}}
 if(fatal)return <PageContainer><div className="py-8"><ResourceError error={fatal} retry={()=>window.location.reload()}/></div></PageContainer>;
 return <PageContainer size="content"><div className="py-8 md:py-12"><ButtonLink href="/profil/ilanlarim" variant="ghost"><ArrowLeft size={18}/>İlanlarım</ButtonLink><h1 className="mt-5 text-3xl font-extrabold">{initialId?'İlanını düzenle':'Bir fotoğrafla başla.'}</h1><p className="mt-2 mb-8 text-[var(--muted)]">Kitabın sende başladığı hikâyeye kampüste devam etsin.</p>{initializing?<p role="status">Taslak hazırlanıyor…</p>:<>
 <section className="mb-8">
  <h2 className="font-bold text-lg mb-3">1. Kitabının fotoğrafları</h2>
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
   {listing?.images.map(i=>(
    <div key={i.id} className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[var(--surface)]">
     {/* The browser requests private image URLs with the viewer's session. */}
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={i.imageUrl} alt="Kitap fotoğrafı" className="h-full w-full object-cover"/>
     <button disabled={busy} type="button" onClick={()=>remove(i.id)} aria-label="Fotoğrafı kaldır" className="absolute right-2 top-2 rounded-full bg-white p-3">
      <Trash2 size={18}/>
     </button>
    </div>
   ))}
   <label className="relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-[var(--surface)] text-center p-3">
    <Camera size={28}/>
    <span className="font-semibold">{busy?'Yükleniyor…':'Fotoğraf ekle'}</span>
    <span className="text-xs text-[var(--muted)]">JPEG, PNG, WebP · 8 MB · en fazla 6</span>
    <input type="file" aria-label="Kitap fotoğrafı yükle" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value='';void upload(selected);}} className="absolute inset-0 opacity-0 cursor-pointer"/>
   </label>
  </div>
  <p className="mt-2 text-sm text-[var(--muted)]">Kişisel bilgi ve konum içermeyen, kendi çektiğin fotoğrafları kullan.</p>
 </section>
 <form ref={formRef} onSubmit={e=>{e.preventDefault();void save(true);}} className="space-y-5"><h2 className="font-bold text-lg">2. Kitabı tanıtalım</h2><Input name="title" label="İlan başlığı" placeholder="Örn. Termodinamik II — Çengel" defaultValue={listing?.title??''} maxLength={120}/><div className="grid gap-4 sm:grid-cols-2"><label className="campus-field__label">Ders<select name="courseId" className="campus-input mt-2 w-full" defaultValue={listing?.courseId??''}><option value="">Ders seç (isteğe bağlı)</option>{meta?.courses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="campus-field__label">Kitabın durumu<select name="condition" className="campus-input mt-2 w-full" defaultValue={listing?.condition??'GOOD'}><option value="LIKE_NEW">Yeni gibi</option><option value="GOOD">İyi</option><option value="FAIR">Kullanılmış</option></select></label><label className="campus-field__label">Fiyat türü<select name="priceMode" className="campus-input mt-2 w-full" defaultValue={listing?.priceMode??'NEGOTIABLE'}><option value="NEGOTIABLE">Teklife açık</option><option value="FIXED">Sabit fiyat</option><option value="FREE">Ücretsiz</option></select></label><Input name="price" label="Fiyat (TL)" type="number" step="0.01" min="0" max="1000000" defaultValue={listing?listing.priceKurus/100:500}/></div><label className="campus-field__label block">Açıklama<textarea name="description" className="campus-input mt-2 min-h-36 w-full" placeholder="Baskı, notlar, yıpranma… Sonraki sahibinin bilmesi gerekenler." defaultValue={listing?.description??''} maxLength={3000}/></label><p className="text-sm text-[var(--muted)]">Burada ödeme alınmaz. Anlaşma sonrası kampüste güvenli, ortak bir alanda buluşun.</p>{error&&<p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}{saved&&<p role="status" className="rounded-lg bg-green-50 p-4 text-green-900 flex gap-2"><Check size={20}/>{saved}</p>}<div className="flex flex-wrap gap-3 border-t border-gray-200 pt-5"><Button type="button" variant="secondary" disabled={busy} onClick={()=>save(false)}>Taslağı kaydet</Button><Button type="submit" disabled={busy}><Upload size={18}/>{busy?'Kaydediliyor…':listing?.status==='ACTIVE'?'Değişiklikleri yayınla':'Önizle ve yayınla'}</Button>{listing&&<ButtonLink href={`/ilan/${listing.id}`} variant="ghost">Önizleme</ButtonLink>}</div></form></>}</div></PageContainer>;
}
