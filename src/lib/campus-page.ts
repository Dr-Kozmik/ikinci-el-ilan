import 'server-only';
import { redirect } from 'next/navigation';
import { getVerifiedIdentity } from './auth';
import { getOptionalActor } from './permissions';

/**
 * Server-side gate for member-only pages (docs/AUDIT-2026-12.md F-17). Signed-out visitors go to
 * `/giris?next=<path>`, members without a profile to `/profil/olustur?next=<path>`; nothing of the
 * page shell renders first. `path` must be a same-origin absolute path (validated again by safeReturnPath).
 */
export async function requireCampusPage(path: string) {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect('/giris?next=' + encodeURIComponent(path));
  const actor = await getOptionalActor();
  if (!actor) redirect('/profil/olustur?next=' + encodeURIComponent(path));
  return actor;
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
