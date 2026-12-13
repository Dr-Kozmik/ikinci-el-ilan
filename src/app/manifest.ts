import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kampüs360 — Kampüsünde kitap paylaş',
    short_name: 'Kampüs360',
    description: 'Akdeniz Üniversitesi pilotunda ders kitaplarını karşılıksız ver ya da takas et.',
    start_url: '/kesfet',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    lang: 'tr',
    icons: [{ src: '/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any' }],
  };
}
