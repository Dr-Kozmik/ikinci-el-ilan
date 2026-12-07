'use client';

import { ActionForm, SelectField } from './action-form';

export function TopicActions({ id, status, pinned }: { id: string; status: string; pinned: boolean }) {
  const options = [
    ...(status === 'OPEN' || status === 'LOCKED' ? [{ value: 'hide', label: 'Gizle' }] : []),
    ...(status === 'HIDDEN' ? [{ value: 'restore', label: 'Geri aç' }] : []),
    ...(status === 'OPEN' ? [{ value: 'lock', label: 'Kilitle' }] : []),
    ...(status === 'LOCKED' ? [{ value: 'unlock', label: 'Kilidi aç' }] : []),
    ...(status === 'OPEN' || status === 'LOCKED' ? [{ value: pinned ? 'unpin' : 'pin', label: pinned ? 'Sabitlemeyi kaldır' : 'Sabitle' }] : []),
  ];
  if (!options.length) return <span className="adm-meta">Silinmiş</span>;
  return (
    <details className="adm-details">
      <summary>Moderasyon</summary>
      <ActionForm
        endpoint={`/api/admin/forum/topics/${id}`}
        submitLabel="İşlemi kaydet"
        transform={(values) =>
          values.action === 'pin' || values.action === 'unpin'
            ? { action: 'pin', pinned: values.action === 'pin', reason: values.reason }
            : { action: values.action, reason: values.reason }
        }
      >
        <SelectField name="action" label="İşlem" options={options} />
      </ActionForm>
    </details>
  );
}

export function PostActions({ id, status }: { id: string; status: string }) {
  if (status === 'DELETED') return <span className="adm-meta">Silinmiş</span>;
  const hidden = status === 'HIDDEN';
  return (
    <details className="adm-details">
      <summary>{hidden ? 'Geri aç' : 'Gizle'}</summary>
      <ActionForm
        endpoint={`/api/admin/forum/posts/${id}`}
        submitLabel={hidden ? 'Yanıtı geri aç' : 'Yanıtı gizle'}
        fixed={{ action: hidden ? 'restore' : 'hide' }}
      />
    </details>
  );
}
