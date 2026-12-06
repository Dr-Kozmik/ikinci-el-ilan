import 'server-only';
import { cache } from 'react';
import { getOptionalActor } from '@/lib/permissions';
import { getCategoryBySlug, getTopic } from './service';

/** Per-request memoised loaders so generateMetadata and the page share one query. Null = not available. */
export const loadTopic = cache(async (id: string) => {
  const actor = await getOptionalActor();
  return actor ? getTopic(actor, id).catch(() => null) : null;
});
export const loadCategory = cache(async (slug: string) => {
  const actor = await getOptionalActor();
  return actor ? getCategoryBySlug(actor, slug).catch(() => null) : null;
});
