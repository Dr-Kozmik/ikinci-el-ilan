import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

/**
 * Only the public landing page is listed; individual listings and forum topics (including
 * any unapproved or removed items) are intentionally excluded from the sitemap.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl().origin + '/', changeFrequency: 'weekly', priority: 1 }];
}
