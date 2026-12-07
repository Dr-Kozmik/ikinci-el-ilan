'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Link from 'next/link';
import { StatusBadge } from '@/components/ui';
import { request } from '@/features/client/api';
import {
  REPORT_ACTIONS_BY_TARGET,
  REPORT_STATUS_LABEL,
  REPORT_TARGET_LABEL,
  isTerminalReportStatus,
} from '@/features/moderation/contracts';
import type { AdminReportDTO } from '../contracts';
import { ActionForm, SelectField } from './action-form';

type Message = { id: string; body: string; createdAt: string; sender: { id: string; displayName: string } };

const ACTION_LABEL: Record<string, string> = {
  START_REVIEW: 'İncelemeyi başlat',
  RESOLVE_REPORT: 'Çözüldü olarak kapat',
  DISMISS_REPORT: 'Raporu reddet',
  HIDE_LISTING: 'İlanı gizle ve kapat',
  VIEW_CONVERSATION: 'Raporlanan sohbeti incele',
  HIDE_TOPIC: 'Konuyu gizle ve kapat',
  HIDE_POST: 'Yanıtı gizle ve kapat',
  WARN_USER: 'İçerik sahibini uyar ve kapat',
};

const TONE = { OPEN: 'attention', IN_REVIEW: 'neutral', RESOLVED: 'positive', DISMISSED: 'neutral' } as const;
const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export function ReportCard({ report, meId }: { report: AdminReportDTO; meId: string }) {
  const router = useRouter();
  // Conversation text is held per report card (keyed by report id in the list), never globally (F-16).
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [assignError, setAssignError] = useState('');
  const closed = isTerminalReportStatus(report.status);
  const actions = REPORT_ACTIONS_BY_TARGET[report.targetType].filter(
    (action) => !(action === 'START_REVIEW' && report.status !== 'OPEN'),
  );
  const mine = report.assignee?.id === meId;

  async function assign(assignToMe: boolean) {
    setAssignError('');
    try {
      await request(`/api/admin/reports/${report.id}/assign`, { method: 'POST', body: JSON.stringify({ assignToMe }) });
      router.refresh();
    } catch (error) {
      setAssignError(error instanceof Error ? error.message : 'İşlem başarısız.');
    }
  }

  return (
    <article className="adm-card" aria-labelledby={`rep-${report.id}`}>
      <div className="adm-card__top">
        <StatusBadge label={REPORT_STATUS_LABEL[report.status]} tone={TONE[report.status]} />
        <StatusBadge label={REPORT_TARGET_LABEL[report.targetType]} />
        {report.duplicateCount > 0 && <StatusBadge label={`${report.duplicateCount + 1} rapor`} tone="negative" />}
        <time className="adm-meta" dateTime={report.createdAt}>{fmt.format(new Date(report.createdAt))}</time>
      </div>
      <h2 id={`rep-${report.id}`} className="adm-card__title">
        {report.targetHref && report.targetLabel ? (
          <Link href={report.targetHref}>{report.targetLabel}</Link>
        ) : (
          (report.targetLabel ?? 'İçerik artık yok')
        )}
      </h2>
      <p className="adm-reason">{report.reason}</p>
      <p className="adm-meta">
        Bildiren: {report.reporter.displayName}
        {report.assignee ? ` · Üstlenen: ${report.assignee.displayName}` : ' · Atanmamış'}
      </p>

      {closed ? (
        <p className="adm-meta">Bu rapor kapatıldı; yeniden işlenemez.</p>
      ) : (
        <div className="adm-actions">
          <div className="adm-actions__row">
            {!mine && (
              <button type="button" className="campus-button campus-button--secondary campus-button--sm" onClick={() => void assign(true)}>
                Bana ata
              </button>
            )}
            {report.assignee && (
              <button type="button" className="campus-button campus-button--ghost campus-button--sm" onClick={() => void assign(false)}>
                Atamayı kaldır
              </button>
            )}
          </div>
          {assignError && <p role="alert" className="adm-msg adm-msg--error">{assignError}</p>}
          <details className="adm-details">
            <summary>İşlem yap</summary>
            <ActionForm
              endpoint={`/api/admin/reports/${report.id}`}
              submitLabel="İşlemi kaydet"
              onDone={(result) => {
                const r = result as { messages?: Message[] };
                if (r.messages) setMessages(r.messages);
              }}
            >
              <SelectField
                name="action"
                label="İşlem"
                options={actions.map((action) => ({ value: action, label: ACTION_LABEL[action] }))}
              />
            </ActionForm>
          </details>
        </div>
      )}

      {messages && (
        <section className="adm-conversation" aria-label="Denetim kayıtlı sohbet incelemesi">
          <h3>Sohbet incelemesi (kayıt altında)</h3>
          {messages.length === 0 && <p className="adm-meta">Sohbette mesaj yok.</p>}
          <ul>
            {messages.map((message) => (
              <li key={message.id}>
                <strong>{message.sender.displayName}</strong>
                <span className="adm-meta"> · {fmt.format(new Date(message.createdAt))}</span>
                <p>{message.body}</p>
              </li>
            ))}
          </ul>
          <button type="button" className="campus-button campus-button--ghost campus-button--sm" onClick={() => setMessages(null)}>
            İncelemeyi kapat
          </button>
        </section>
      )}
    </article>
  );
}
