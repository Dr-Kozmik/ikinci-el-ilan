import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

const STATIC_PUBLIC_PATHS = [
  '/',
  '/hakkimizda',
  '/nasil-calisir',
  '/sss',
  '/iletisim',
  '/topluluk-kurallari',
  '/gizlilik',
  '/kullanim-kosullari',
] as const;

/**
 * Only the public landing page and static info pages are listed; individual listings and forum
 * topics (including any unapproved or removed items) are intentionally excluded from the sitemap.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteUrl().origin;
  return STATIC_PUBLIC_PATHS.map((pathname) => ({
    url: origin + pathname,
    changeFrequency: pathname === '/' ? 'weekly' : 'monthly',
    priority: pathname === '/' ? 1 : 0.6,
  }));
}
