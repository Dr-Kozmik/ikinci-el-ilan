import { safeReturnPath } from '@/features/auth/policy';

/** Sign-in link that returns to `path` (same allow-list as the sign-in page; unknown paths fall back to /kesfet). */
export function guestLoginHref(path: string): string {
  return `/giris?next=${encodeURIComponent(safeReturnPath(path))}`;
}

export const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Istanbul',
});

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}
