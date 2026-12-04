import {Suspense} from 'react';
import {Marketplace} from '@/features/client/marketplace';
export default function Page(){return <Suspense fallback={<p className="p-8">Yükleniyor…</p>}><Marketplace favorites/></Suspense>;}
