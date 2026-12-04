'use client';
export class ClientError extends Error { constructor(message:string,public status:number,public code:string){super(message);} }
export async function request<T>(url:string,options:RequestInit={}):Promise<T>{
 const r=await fetch(url,{...options,headers:{...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),...options.headers},cache:'no-store'});
 const body:unknown=await r.json().catch(()=>null);
 if(!r.ok){const e=body as {message?:string;code?:string}|null;throw new ClientError(e?.message??'Bağlantı kurulamadı. Tekrar dene.',r.status,e?.code??'UNKNOWN');}
 return body as T;
}
export function money(kurus:number){return new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:0}).format(kurus/100);}
