import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';

/** Presentational helpers for the admin pages (server and client safe). Styles live in src/app/yonetim/admin.css. */

export function AdminHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="adm-header">
      <div>
        <h1 className="adm-title">{title}</h1>
        {description && <p className="adm-lead">{description}</p>}
      </div>
      {actions && <div className="adm-header__actions">{actions}</div>}
    </header>
  );
}

export type FilterOption = { value: string; label: string };

/** Link chips (no JavaScript needed). `current` is the active value; '' means "all". */
export function FilterChips({
  label,
  basePath,
  param,
  options,
  current,
  keep,
}: {
  label: string;
  basePath: string;
  param: string;
  options: FilterOption[];
  current: string;
  keep?: Record<string, string | undefined>;
}) {
  const hrefFor = (value: string) => {
    const params = new URLSearchParams();
    for (const [key, v] of Object.entries(keep ?? {})) if (v) params.set(key, v);
    if (value) params.set(param, value);
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  return (
    <nav className="adm-chips" aria-label={label}>
      {options.map((option) => (
        <Link
          key={option.value || 'all'}
          href={hrefFor(option.value)}
          className="adm-chip"
          aria-current={current === option.value ? 'true' : undefined}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

export function SearchForm({
  basePath,
  q,
  placeholder,
  hidden,
}: {
  basePath: string;
  q?: string;
  placeholder: string;
  hidden?: Record<string, string | undefined>;
}) {
  return (
    <form action={basePath} method="get" className="adm-search" role="search">
      {Object.entries(hidden ?? {}).map(([key, value]) => (value ? <input key={key} type="hidden" name={key} value={value} /> : null))}
      <label className="sr-only" htmlFor="adm-q">{placeholder}</label>
      <input id="adm-q" name="q" defaultValue={q} placeholder={placeholder} className="campus-input" maxLength={80} />
      <button type="submit" className="campus-button campus-button--forest campus-button--md">Ara</button>
    </form>
  );
}

export function Pager({ basePath, params, nextCursor }: { basePath: string; params: Record<string, string | undefined>; nextCursor: string | null }) {
  if (!nextCursor) return null;
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) qs.set(key, value);
  qs.set('cursor', nextCursor);
  return (
    <div className="adm-pager">
      <ButtonLink href={`${basePath}?${qs.toString()}`} variant="secondary">Devamını göster</ButtonLink>
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function ForbiddenNotice({ needs }: { needs: string }) {
  return (
    <div className="campus-state" role="alert">
      <h2 className="campus-state__title">Bu bölüm için yetkin yok</h2>
      <div className="campus-state__description">{needs}</div>
    </div>
  );
}
