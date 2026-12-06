import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

/** Only the public landing page is listed; everything else requires a campus login. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl().origin + '/', changeFrequency: 'weekly', priority: 1 }];
}
