'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { StatusBadge } from '@/components/ui';
import type { AdminPersonDTO } from '@/features/admin/contracts';
import type {
  ModerationDecisionResultDTO,
  ModerationTargetValue,
  SubmissionDecisionValue,
  SubmissionKindValue,
} from '@/features/admin/moderation-contracts';
import { SUBMISSION_DECISION_LABEL, SUBMISSION_DECISION_TONE } from '@/features/admin/moderation-ui';
import { ClientError, request } from '@/features/client/api';

const REASON_MIN = 10;
const REASON_MAX = 500;
const INTERNAL_NOTE_MAX = 1000;

type Props = {
  submissionId: string;
  expectedRevision: number;
  target: ModerationTargetValue;
  kind: SubmissionKindValue;
  decision: SubmissionDecisionValue;
  isSelfSubmission: boolean;
  decidedBy: AdminPersonDTO | null;
  decidedAtLabel: string | null;
  reason: string | null;
  internalNote: string | null;
  queueHref: string;
  queueLabel: string;
};

export function SubmissionReview({
  submissionId,
  expectedRevision,
  target,
  kind,
  decision,
  isSelfSubmission,
  decidedBy,
  decidedAtLabel,
  reason: decidedReason,
  internalNote: decidedInternalNote,
  queueHref,
  queueLabel,
}: Props) {
  const router = useRouter();
  const reasonId = useId();
  const noteId = useId();

  const [reason, setReason] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [busyAction, setBusyAction] = useState<'approve' | 'reject' | null>(null);
  const [staleConflict, setStaleConflict] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState<{
    decision: 'APPROVED' | 'REJECTED';
    text: string;
  } | null>(null);

  const trimmedReason = reason.trim();
  const reasonLength = trimmedReason.length;
  const reasonInvalid = reasonLength > 0 && (reasonLength < REASON_MIN || reasonLength > REASON_MAX);

  function handleRequestError(error: unknown) {
    if (error instanceof ClientError && (error.status === 409 || error.code === 'STALE_SUBMISSION')) {
      setStaleConflict(true);
      setErrorMessage(null);
      return;
    }
    setErrorMessage(error instanceof Error ? error.message : 'İşlem sırasında bir hata oluştu.');
  }

  async function handleApprove() {
    setBusyAction('approve');
    setErrorMessage(null);
    setStaleConflict(false);
    try {
      await request<ModerationDecisionResultDTO>(
        `/api/admin/moderation/submissions/${encodeURIComponent(submissionId)}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ expectedRevision }),
        },
      );
      const text =
        kind === 'EDIT'
          ? target === 'LISTING'
            ? 'Düzenleme onaylandı ve canlı ilana uygulandı.'
            : 'Düzenleme onaylandı ve canlı konuya uygulandı.'
          : target === 'LISTING'
            ? 'İlan onaylandı ve yayına alındı.'
            : 'Forum konusu onaylandı ve yayına alındı.';
      setCompleted({ decision: 'APPROVED', text });
      router.refresh();
    } catch (error) {
      handleRequestError(error);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStaleConflict(false);

    if (reasonLength < REASON_MIN) {
      setErrorMessage(`Ret gerekçesi en az ${REASON_MIN} karakter olmalı.`);
      return;
    }
    if (reasonLength > REASON_MAX) {
      setErrorMessage(`Ret gerekçesi en fazla ${REASON_MAX} karakter olabilir.`);
      return;
    }
    const trimmedNote = internalNote.trim();
    if (trimmedNote.length > INTERNAL_NOTE_MAX) {
      setErrorMessage(`İç not en fazla ${INTERNAL_NOTE_MAX} karakter olabilir.`);
      return;
    }

    setBusyAction('reject');
    try {
      const payload: { expectedRevision: number; reason: string; internalNote?: string } = {
        expectedRevision,
        reason: trimmedReason,
        ...(trimmedNote ? { internalNote: trimmedNote } : {}),
      };
      await request<ModerationDecisionResultDTO>(
        `/api/admin/moderation/submissions/${encodeURIComponent(submissionId)}/reject`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setCompleted({
        decision: 'REJECTED',
        text:
          kind === 'EDIT'
            ? 'Düzenleme reddedildi. Yayındaki sürüm korundu ve kullanıcıya gerekçe bildirildi.'
            : 'Gönderim reddedildi ve kullanıcıya gerekçe bildirildi.',
      });
      router.refresh();
    } catch (error) {
      handleRequestError(error);
    } finally {
      setBusyAction(null);
    }
  }

  if (completed) {
    return (
      <section className="adm-panel" aria-label="Karar sonucu">
        <h2 className="adm-panel__title">Karar kaydedildi</h2>
        <div className="adm-alert adm-alert--success" role="status">
          <p>{completed.text}</p>
        </div>
        <div className="adm-actions__row">
          <Link href={queueHref} className="campus-button campus-button--forest campus-button--md">
            {queueLabel}
          </Link>
        </div>
      </section>
    );
  }

  if (decision !== 'PENDING') {
    return (
      <section className="adm-panel" aria-label="Karar bilgisi">
        <h2 className="adm-panel__title">Karar bilgisi</h2>
        <dl className="adm-kv">
          <div className="adm-kv__row">
            <dt>Durum</dt>
            <dd>
              <StatusBadge
                label={SUBMISSION_DECISION_LABEL[decision]}
                tone={SUBMISSION_DECISION_TONE[decision]}
              />
            </dd>
          </div>
          {decidedBy && (
            <div className="adm-kv__row">
              <dt>Karar veren</dt>
              <dd>{decidedBy.displayName}</dd>
            </div>
          )}
          {decidedAtLabel && (
            <div className="adm-kv__row">
              <dt>Karar zamanı</dt>
              <dd>{decidedAtLabel}</dd>
            </div>
          )}
          {decidedReason && (
            <div className="adm-kv__row">
              <dt>Kullanıcıya gösterilen gerekçe</dt>
              <dd className="adm-reason">{decidedReason}</dd>
            </div>
          )}
          {decidedInternalNote && (
            <div className="adm-kv__row">
              <dt>İç not</dt>
              <dd className="adm-reason">{decidedInternalNote}</dd>
            </div>
          )}
        </dl>
      </section>
    );
  }

  if (isSelfSubmission) {
    return (
      <section className="adm-panel" aria-label="Karar yetkisi">
        <h2 className="adm-panel__title">Karar işlemi</h2>
        <div className="adm-alert adm-alert--warning" role="status">
          <p>Kendi içeriğini onaylayamaz veya reddedemezsin. Başka bir moderatör veya yönetici incelemelidir.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="adm-panel" aria-label="Onay ve ret kararı">
      <h2 className="adm-panel__title">Karar ver</h2>

      {staleConflict && (
        <div className="adm-alert adm-alert--warning" role="alert">
          <p>Bu gönderim güncellendi, sayfayı yenile</p>
          <div>
            <button
              type="button"
              className="campus-button campus-button--forest campus-button--sm"
              onClick={() => window.location.reload()}
            >
              Sayfayı yenile
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="adm-alert adm-alert--error" role="alert">
          <p>{errorMessage}</p>
        </div>
      )}

      <div className="adm-decision-box">
        <div>
          <p className="adm-meta">
            {kind === 'EDIT'
              ? 'Onayladığında önerilen değişiklikler canlı içeriğe uygulanır ve kullanıcıya bildirim gider.'
              : 'Onayladığında içerik kampüste herkese açık yayına alınır ve kullanıcıya bildirim gider.'}
          </p>
          <div className="adm-actions__row">
            <button
              type="button"
              disabled={busyAction !== null}
              className="campus-button campus-button--forest campus-button--md"
              onClick={() => void handleApprove()}
            >
              {busyAction === 'approve' ? 'Onaylanıyor…' : 'Onayla'}
            </button>
          </div>
        </div>

        <hr className="adm-decision-divider" />

        <form className="adm-stack" onSubmit={(event) => void handleReject(event)} noValidate>
          <div className="campus-field">
            <label className="campus-field__label" htmlFor={reasonId}>
              Kullanıcıya gösterilecek ret gerekçesi
            </label>
            <textarea
              id={reasonId}
              name="reason"
              required
              minLength={REASON_MIN}
              maxLength={REASON_MAX}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={busyAction !== null}
              placeholder="Örn: Kitabın ders bilgisi ve fotoğrafı eksik. Eksikleri tamamlayıp tekrar gönderebilirsin."
              className="campus-input adm-textarea"
              aria-describedby={`${reasonId}-count`}
            />
            <p
              id={`${reasonId}-count`}
              className={reasonInvalid ? 'adm-char-count adm-char-count--invalid' : 'adm-char-count'}
            >
              {reasonLength} / {REASON_MAX} karakter (en az {REASON_MIN} karakter)
            </p>
          </div>

          <div className="campus-field">
            <label className="campus-field__label" htmlFor={noteId}>
              İç not (isteğe bağlı, kullanıcı görmez)
            </label>
            <textarea
              id={noteId}
              name="internalNote"
              maxLength={INTERNAL_NOTE_MAX}
              rows={2}
              value={internalNote}
              onChange={(event) => setInternalNote(event.target.value)}
              disabled={busyAction !== null}
              placeholder="Yalnızca moderatör ve yöneticilerin göreceği not"
              className="campus-input adm-textarea"
            />
          </div>

          <div className="adm-actions__row">
            <button type="submit" disabled={busyAction !== null} className="adm-button-danger">
              {busyAction === 'reject' ? 'Reddediliyor…' : 'Reddet'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
