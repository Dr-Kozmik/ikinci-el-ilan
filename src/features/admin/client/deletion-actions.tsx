'use client';

import { ActionForm, SelectField } from './action-form';

export function DeletionActions({ id }: { id: string }) {
  return (
    <details className="adm-details">
      <summary>Sonuçlandır</summary>
      <ActionForm endpoint={`/api/admin/deletion-requests/${id}`} submitLabel="Kararı kaydet" reasonName="note" reasonLabel="Not (denetim kaydına yazılır)">
        <SelectField
          name="decision"
          label="Karar"
          options={[
            { value: 'DONE', label: 'İşlendi (hesap elle silindi)' },
            { value: 'REJECTED', label: 'Reddedildi' },
          ]}
        />
      </ActionForm>
    </details>
  );
}
