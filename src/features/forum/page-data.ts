import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getOptionalViewer, type Viewer } from '@/lib/viewer';
import { enforceGuestRead } from './access';
import { getCategoryBySlug, getTopic } from './service';


/**
 * Page entry for the read pages (/forum, category, topic, search): a member Actor or a guest. No redirect.
 * Memoised per request so generateMetadata and the page charge the guest throttle once.
 */
export const getForumPageViewer = cache(async (): Promise<Viewer> => {
  const requestHeaders = await headers();
  const viewer = await getOptionalViewer();
  if (!viewer) notFound();
  await enforceGuestRead(viewer, requestHeaders);
  return viewer;
});

/** Per-request memoised loaders so generateMetadata and the page share one query. Null = not available. */
export const loadTopic = cache(async (id: string) => {
  const viewer = await getForumPageViewer().catch(() => null);
  return viewer ? getTopic(viewer, id).catch(() => null) : null;
});
export const loadCategory = cache(async (slug: string) => {
  const viewer = await getForumPageViewer().catch(() => null);
  return viewer ? getCategoryBySlug(viewer, slug).catch(() => null) : null;
});
