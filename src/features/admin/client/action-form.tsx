'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { request } from '@/features/client/api';

type Props = {
  endpoint: string;
  submitLabel: string;
  /** Extra controls (selects, number inputs). Their `name`s are read from the form. */
  children?: ReactNode;
  /** Fields merged into the request body. */
  fixed?: Record<string, unknown>;
  reasonName?: string;
  reasonLabel?: string;
  /** No free-text field (e.g. simple confirm buttons). */
  noReason?: boolean;
  tone?: 'forest' | 'secondary' | 'primary';
  /** Maps raw form values to the request body (e.g. `durationDays: 'permanent'` -> null). */
  transform?: (values: Record<string, string>) => Record<string, unknown>;
  onDone?: (result: unknown) => void;
  minLength?: number;
};

/** One admin action: reason textarea + submit, POST as JSON, then refresh the server-rendered page. */
export function ActionForm({
  endpoint,
  submitLabel,
  children,
  fixed,
  reasonName = 'reason',
  reasonLabel = 'Gerekçe',
  noReason,
  tone = 'forest',
  transform,
  onDone,
  minLength = 10,
}: Props) {
  const router = useRouter();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function submit(form: HTMLFormElement) {
    const values = Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));
    setBusy(true);
    setMessage(null);
    try {
      const body = { ...(transform ? transform(values) : values), ...fixed };
      const result = await request<unknown>(endpoint, { method: 'POST', body: JSON.stringify(body) });
      setMessage({ kind: 'ok', text: 'İşlem kaydedildi.' });
      form.reset();
      onDone?.(result);
      router.refresh();
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'İşlem başarısız.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="adm-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
    >
      {children}
      {!noReason && (
        <div className="campus-field">
          <label className="campus-field__label" htmlFor={`${id}-reason`}>{reasonLabel}</label>
          <textarea
            id={`${id}-reason`}
            name={reasonName}
            required
            minLength={minLength}
            maxLength={1000}
            rows={2}
            className="campus-input adm-textarea"
          />
        </div>
      )}
      <button type="submit" disabled={busy} className={`campus-button campus-button--${tone} campus-button--md`}>
        {busy ? 'Kaydediliyor…' : submitLabel}
      </button>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'adm-msg adm-msg--error' : 'adm-msg'}>
          {message.text}
        </p>
      )}
    </form>
  );
}

export function SelectField({
  name,
  label,
  options,
  defaultValue,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
}) {
  const id = useId();
  return (
    <div className="campus-field">
      <label className="campus-field__label" htmlFor={id}>{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} className="campus-input">
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}
