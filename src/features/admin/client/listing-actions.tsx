'use client';

import { ActionForm } from './action-form';

export function ListingActions({ id, status }: { id: string; status: string }) {
  if (status === 'DRAFT') return <span className="adm-meta">Taslak</span>;
  // Owner-deleted listings are read-only history for staff (ADR-019).
  if (status === 'DELETED') return <span className="adm-meta">Sahibi sildi · salt okunur</span>;
  const hidden = status === 'HIDDEN';
  return (
    <details className="adm-details">
      <summary>{hidden ? 'Yeniden yayınla' : 'Gizle'}</summary>
      <ActionForm
        endpoint={`/api/admin/listings/${id}`}
        submitLabel={hidden ? 'İlanı geri aç' : 'İlanı gizle'}
        tone={hidden ? 'navy' : 'primary'}
        fixed={{ action: hidden ? 'RESTORE' : 'HIDE' }}
      />
    </details>
  );
}
