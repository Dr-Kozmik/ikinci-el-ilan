import 'server-only';
import { redirect } from 'next/navigation';
import { getVerifiedIdentity } from './auth';
import { getOptionalActor, type Actor } from './permissions';

/**
 * Server-side gate for member-only pages (docs/AUDIT-2026-12.md F-17, ADR-012). Returns the member `Actor`, or
 * `null` when nobody is signed in: the page then renders `<LoginRequired path=... />` inside the normal shell
 * (no redirect, no member data, no member API call). A signed-in account without a profile is redirected to
 * `/profil/olustur?next=<path>`. `path` must be a same-origin absolute path incl. query (validated again by safeReturnPath).
 */
export async function getCampusPageActor(path: string): Promise<Actor | null> {
  const identity = await getVerifiedIdentity();
  if (!identity) return null;
  const actor = await getOptionalActor();
  if (!actor) redirect('/profil/olustur?next=' + encodeURIComponent(path));
  return actor;
}

/** `guest` = no verified member session (also a signed-in account without a profile): read-only browsing, ADR-012. */
export type ViewerKind = 'member' | 'guest';

/** For public-read pages (/kesfet, /ilan/[id]): no redirect, the page learns who is looking from the server. */
export async function getViewerKind(): Promise<ViewerKind> {
  try {
    return (await getOptionalActor()) ? 'member' : 'guest';
  } catch {
    // e.g. CAMPUS_UNAVAILABLE (503): the shell and public pages must still render, as read-only guest views.
    return 'guest';
  }
}

/** Rebuilds `/path?query` from Next's `searchParams` so the member returns to the exact filtered view after login. */
export function pathWithQuery(path: string, searchParams: Record<string, string | string[] | undefined> = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
