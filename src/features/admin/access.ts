import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getVerifiedIdentity } from '@/lib/auth';
import { getOptionalActor, isAdmin, isModerator, type Actor } from '@/lib/permissions';

export type StaffAccess = { actor: Actor; forbidden: boolean };

/**
 * Server-side gate for every /yonetim page (layouts are not re-run on client navigation, so each page
 * calls this itself in addition to the layout): anonymous -> /giris?next=, ordinary member -> 404,
 * MODERATOR on an ADMIN-only page -> `forbidden: true` (the page renders a forbidden state).
 */
export async function requireStaff(path: string, min: 'MODERATOR' | 'ADMIN' = 'MODERATOR'): Promise<StaffAccess> {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect(`/giris?next=${encodeURIComponent(path)}`);
  const actor = await getOptionalActor();
  if (!actor) redirect(`/profil/olustur?next=${encodeURIComponent(path)}`);
  if (!isModerator(actor)) notFound();
  return { actor, forbidden: min === 'ADMIN' && !isAdmin(actor) };
}

export function singleParam(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

/** Turns invalid filter input (ZodError / 400) into `null` so a page can show a "filter invalid" state. */
export async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    const e = error as { name?: string; status?: number };
    if (e?.name === 'ZodError' || e?.status === 400) return null;
    throw error;
  }
}
