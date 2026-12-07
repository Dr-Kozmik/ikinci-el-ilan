'use client';

import { ActionForm } from './action-form';

export function ListingActions({ id, status }: { id: string; status: string }) {
  if (status === 'DRAFT') return <span className="adm-meta">Taslak</span>;
  const hidden = status === 'HIDDEN';
  return (
    <details className="adm-details">
      <summary>{hidden ? 'Yeniden yayınla' : 'Gizle'}</summary>
      <ActionForm
        endpoint={`/api/admin/listings/${id}`}
        submitLabel={hidden ? 'İlanı geri aç' : 'İlanı gizle'}
        tone={hidden ? 'forest' : 'primary'}
        fixed={{ action: hidden ? 'RESTORE' : 'HIDE' }}
      />
    </details>
  );
}
