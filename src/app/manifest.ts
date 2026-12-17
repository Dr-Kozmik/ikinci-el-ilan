import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kampüs360 — Akademik Dayanışma ve Paylaşım',
    short_name: 'Kampüs360',
    description:
      'Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları için karşılıksız akademik materyal paylaşım platformu.',
    start_url: '/kesfet',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#011a46',
    lang: 'tr',
    icons: [{ src: '/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any' }],
  };
}
