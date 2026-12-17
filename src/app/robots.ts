import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

/**
 * Listings, messages, the forum and profiles are members-only (campus e-mail login), so crawlers get the public
 * landing page and static info pages only. Member routes also send `noindex` through the root metadata.
 */
const PUBLIC_ALLOW = [
  '/$',
  '/hakkimizda',
  '/nasil-calisir',
  '/sss',
  '/iletisim',
  '/topluluk-kurallari',
  '/gizlilik',
  '/kullanim-kosullari',
];

const APP_DISALLOW = [
  '/api/',
  '/giris',
  '/dogrula',
  '/kesfet',
  '/ilan',
  '/ilanlarim',
  '/mesajlar',
  '/kaydedilenler',
  '/profil',
  '/bildirimler',
  '/ayarlar',
  '/forum',
  '/yonetim',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: PUBLIC_ALLOW, disallow: APP_DISALLOW }],
    sitemap: new URL('/sitemap.xml', siteUrl()).toString(),
  };
}
