import type { Metadata } from 'next';
import type { ListingCardDTO } from '@/components/listing-card';
import { PublicLanding } from '@/features/ui/public-landing';

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  openGraph: {
    title: 'kampüs. | Kampüsünde ikinci el',
    description: 'Akdeniz Üniversitesi pilotunda kampüsüne yakın ikinci el ders kitaplarını keşfet.',
    type: 'website',
    locale: 'tr_TR',
  },
};

const syntheticLandingSamples: readonly ListingCardDTO[] = [
  {
    id: 'sample-termodinamik-2',
    title: 'Termodinamik II — Ders Kitabı',
    priceKurus: 48000,
    status: 'ACTIVE',
    condition: 'LIKE_NEW',
    courseName: 'Termodinamik II',
    departmentName: 'Makine Mühendisliği',
    imageUrl: '/assets/demo/termodinamik-2.webp',
  },
  {
    id: 'sample-mukavemet-1',
    title: 'Mukavemet I — Temiz Nüsha',
    priceKurus: 38000,
    status: 'ACTIVE',
    condition: 'GOOD',
    courseName: 'Mukavemet I',
    departmentName: 'Makine Mühendisliği',
    imageUrl: '/assets/demo/mukavemet-1.webp',
  },
  {
    id: 'sample-akiskanlar-mekanigi',
    title: 'Akışkanlar Mekaniği',
    priceKurus: 42000,
    status: 'ACTIVE',
    condition: 'GOOD',
    courseName: 'Akışkanlar Mekaniği',
    departmentName: 'Makine Mühendisliği',
    imageUrl: '/assets/demo/akiskanlar-mekanigi.webp',
  },
  {
    id: 'sample-veri-yapilari',
    title: 'Veri Yapıları ve Algoritmalar',
    priceKurus: 45000,
    status: 'ACTIVE',
    condition: 'LIKE_NEW',
    courseName: 'Veri Yapıları ve Algoritmalar',
    departmentName: 'Bilgisayar Mühendisliği',
    imageUrl: '/assets/demo/veri-yapilari.webp',
  },
];

export default function Page() {
  return <PublicLanding listings={syntheticLandingSamples} />;
}
