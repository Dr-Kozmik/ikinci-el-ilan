'use client';
import {useCallback,useEffect,useState} from 'react';
import {request,ClientError} from './api';
export function useResource<T>(url:string|null){
 const [data,setData]=useState<T|null>(null);const [error,setError]=useState<ClientError|null>(null);const [loading,setLoading]=useState(true);
 const refresh=useCallback(async()=>{if(!url){setLoading(false);return;}try{setData(await request<T>(url));setError(null);}catch(e){setError(e instanceof ClientError?e:new ClientError('Bağlantını kontrol et.',0,'NETWORK'));}finally{setLoading(false);}},[url]);
 useEffect(()=>{void refresh();},[refresh]);
 return {data,error,loading,refresh,setData};
}
export function ResourceError({error,retry}:{error:ClientError,retry:()=>void}){
 return <div role="alert" className="rounded-xl border border-gray-200 bg-white p-6 space-y-3"><h2 className="text-xl font-bold">{error.status===401?'Öğrenci hesabınla giriş yap':error.status===403?'Bu alana erişimin yok':'İşlem tamamlanamadı'}</h2><p>{error.message}</p>{error.status===401?<a href="/giris" className="campus-button campus-button--primary campus-button--md">Giriş yap</a>:<button onClick={retry} className="campus-button campus-button--secondary campus-button--md">Tekrar dene</button>}</div>;
}
