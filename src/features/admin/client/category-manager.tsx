'use client';

import { useId } from 'react';
import type { AdminForumCategoryDTO } from '../forum';
import { ActionForm } from './action-form';

function NumberField({ name, label, defaultValue }: { name: string; label: string; defaultValue: number }) {
  const id = useId();
  return (
    <div className="campus-field">
      <label className="campus-field__label" htmlFor={id}>{label}</label>
      <input id={id} name={name} type="number" min={0} max={1000} defaultValue={defaultValue} className="campus-input" required />
    </div>
  );
}

function TextField({ name, label, defaultValue, required = true, pattern }: { name: string; label: string; defaultValue?: string; required?: boolean; pattern?: string }) {
  const id = useId();
  return (
    <div className="campus-field">
      <label className="campus-field__label" htmlFor={id}>{label}</label>
      <input id={id} name={name} defaultValue={defaultValue} required={required} pattern={pattern} className="campus-input" maxLength={280} />
    </div>
  );
}

export function NewCategoryForm() {
  return (
    <details className="adm-details">
      <summary>Yeni kategori ekle</summary>
      <ActionForm
        endpoint="/api/admin/forum/categories"
        submitLabel="Kategoriyi ekle"
        fixed={{ action: 'create' }}
        transform={(v) => ({ slug: v.slug, name: v.name, description: v.description, sortOrder: Number(v.sortOrder), reason: v.reason })}
      >
        <TextField name="name" label="Ad" />
        <TextField name="slug" label="Adres (küçük harf, tire)" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        <TextField name="description" label="Açıklama" required={false} />
        <NumberField name="sortOrder" label="Sıra" defaultValue={0} />
      </ActionForm>
    </details>
  );
}

export function CategoryRow({ category }: { category: AdminForumCategoryDTO }) {
  return (
    <div className="adm-stack">
      <details className="adm-details">
        <summary>Düzenle</summary>
        <ActionForm
          endpoint="/api/admin/forum/categories"
          submitLabel="Değişiklikleri kaydet"
          fixed={{ action: 'update', id: category.id }}
          transform={(v) => ({ name: v.name, description: v.description, sortOrder: Number(v.sortOrder), reason: v.reason })}
        >
          <TextField name="name" label="Ad" defaultValue={category.name} />
          <TextField name="description" label="Açıklama" defaultValue={category.description} required={false} />
          <NumberField name="sortOrder" label="Sıra" defaultValue={category.sortOrder} />
        </ActionForm>
      </details>
      <details className="adm-details">
        <summary>{category.archived ? 'Arşivden çıkar' : 'Arşivle'}</summary>
        <ActionForm
          endpoint="/api/admin/forum/categories"
          submitLabel={category.archived ? 'Arşivden çıkar' : 'Arşivle'}
          fixed={{ action: category.archived ? 'unarchive' : 'archive', id: category.id }}
        />
      </details>
    </div>
  );
}
