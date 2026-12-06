import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'kampüs. — Kampüsünde ikinci el',
    short_name: 'kampüs.',
    description: 'Akdeniz Üniversitesi pilotunda kampüsüne yakın ikinci el ders kitapları.',
    start_url: '/kesfet',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    lang: 'tr',
    icons: [{ src: '/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any' }],
  };
}
