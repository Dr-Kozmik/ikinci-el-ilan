'use client';

import { ActionForm } from './action-form';

/** Approve / reject buttons for one pending listing photo (ADR-013). */
export function ImageActions({ id, profile = false }: { id: string; profile?: boolean }) {
  return (
    <div className="grid gap-2">
      <ActionForm endpoint={`/api/admin/${profile ? 'profile-photos' : 'images'}/${id}`} submitLabel="Onayla" noReason fixed={{ decision: 'APPROVE' }} />
      <details className="adm-details">
        <summary>Reddet</summary>
        <ActionForm
          endpoint={`/api/admin/${profile ? 'profile-photos' : 'images'}/${id}`}
          submitLabel="Fotoğrafı reddet"
          tone="primary"
          reasonLabel="Gerekçe (ilan sahibine gösterilir)"
          minLength={5}
          fixed={{ decision: 'REJECT' }}
        />
      </details>
    </div>
  );
}
