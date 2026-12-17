import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { SubmissionReview } from '@/features/admin/client/submission-review';
import { getModerationSubmission } from '@/features/admin/moderation-queue';
import {
  CONTENT_MODERATION_STATUS_LABEL,
  IMAGE_MODERATION_STATUS_LABEL,
  IMAGE_MODERATION_STATUS_TONE,
  IMAGE_REVISION_STATE_LABEL,
  IMAGE_REVISION_STATE_TONE,
  LISTING_CATEGORY_LABEL,
  LISTING_CONDITION_LABEL,
  LISTING_MATERIAL_TYPE_LABEL,
  LISTING_PRICE_MODE_LABEL,
  MODERATION_TARGET_LABEL,
  SUBMISSION_DECISION_LABEL,
  SUBMISSION_DECISION_TONE,
  SUBMISSION_KIND_LABEL,
  SUBMISSION_KIND_TONE,
  formatDiffValue,
} from '@/features/admin/moderation-ui';
import { AdminHeader, formatDate } from '@/features/admin/ui';
import { fileKindLabel, formatFileSize } from '@/features/listings/categories';
import { parseForumTopicSnapshot, parseListingSnapshot } from '@/features/moderation/snapshots';
import { AppError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gönderim inceleme | Yönetim' };

type Params = Promise<{ submissionId: string }>;

export default async function SubmissionReviewPage({ params }: { params: Params }) {
  const { submissionId } = await params;
  const { actor } = await requireStaff(`/yonetim/onay/${submissionId}`);

  let detail;
  try {
    detail = await getModerationSubmission(actor, submissionId);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }

  const { submission, author, targetCurrent, diff, images, files, history } = detail;
  const isListing = submission.target === 'LISTING';
  const queueHref = isListing ? '/yonetim/onay/ilanlar' : '/yonetim/onay/forum';
  const queueLabel = isListing ? 'İlan onay kuyruğuna dön' : 'Forum onay kuyruğuna dön';
  const isSelfSubmission = author.id === actor.userId;

  const listingSnap = isListing ? parseListingSnapshot(submission.snapshot) : null;
  const topicSnap = !isListing ? parseForumTopicSnapshot(submission.snapshot) : null;
  const liveListing = targetCurrent?.target === 'LISTING' ? targetCurrent : null;
  const liveTopic = targetCurrent?.target === 'FORUM_TOPIC' ? targetCurrent : null;

  const isLegacySwap = isListing && (liveListing?.priceMode === 'SWAP' || listingSnap?.priceMode === 'SWAP');
  const displayMaterialType = listingSnap?.materialType ?? liveListing?.materialType ?? 'PHYSICAL';
  const displayCondition = listingSnap ? listingSnap.condition : (liveListing?.condition ?? null);
  const showRightsConfirmation =
    displayMaterialType === 'DIGITAL' || liveListing?.materialType === 'DIGITAL' || Boolean(liveListing?.rightsConfirmedAt);
  const showFilesSection = isListing ? files.length > 0 || displayMaterialType === 'DIGITAL' : files.length > 0;

  const displayTitle =
    (isListing ? listingSnap?.title ?? liveListing?.title : topicSnap?.title ?? liveTopic?.title) ??
    'Başlıksız gönderim';

  return (
    <div className="adm-detail-stack">
      <div>
        <Link href={queueHref} className="adm-back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{queueLabel}</span>
        </Link>
        <AdminHeader
          title={displayTitle}
          description={`Revizyon #${submission.revision} · Gönderim zamanı: ${formatDate(submission.submittedAt)}`}
        />
        <div className="adm-queue-card__badges">
          <StatusBadge label={MODERATION_TARGET_LABEL[submission.target]} tone="neutral" />
          <StatusBadge label={SUBMISSION_KIND_LABEL[submission.kind]} tone={SUBMISSION_KIND_TONE[submission.kind]} />
          <StatusBadge
            label={SUBMISSION_DECISION_LABEL[submission.decision]}
            tone={SUBMISSION_DECISION_TONE[submission.decision]}
          />
          <StatusBadge label={`Revizyon #${submission.revision}`} tone="neutral" />
        </div>
      </div>

      {/* Legacy swap warning */}
      {isLegacySwap && (
        <div className="adm-alert adm-alert--warning" role="status">
          <p>
            <strong>Eski takas ilanı:</strong> Bu ilan platformun takas döneminden kalmadır. Kampüs360 artık yalnızca
            karşılıksız akademik paylaşımları kabul eder; gerekçe belirterek reddedebilir ve ilan sahibini karşılıksız
            olarak yeniden göndermeye yönlendirebilirsin.
          </p>
        </div>
      )}

      {/* Author box */}
      <section className="adm-panel adm-panel--surface" aria-label="Gönderen bilgileri">
        <h2 className="adm-panel__title">Gönderen hesap</h2>
        <dl className="adm-kv">
          <div className="adm-kv__row">
            <dt>Görünen ad</dt>
            <dd>{author.displayName}</dd>
          </div>
          <div className="adm-kv__row">
            <dt>E-posta doğrulaması</dt>
            <dd>
              <StatusBadge
                label={author.emailVerified ? 'Öğrenci e-postası doğrulandı' : 'Doğrulanmadı'}
                tone={author.emailVerified ? 'positive' : 'negative'}
              />
              {author.emailVerified && author.emailVerifiedAt && (
                <span className="adm-meta">Doğrulama: {formatDate(author.emailVerifiedAt)}</span>
              )}
            </dd>
          </div>
          {author.departmentName && (
            <div className="adm-kv__row">
              <dt>Bölüm</dt>
              <dd>{author.departmentName}</dd>
            </div>
          )}
          {targetCurrent && (
            <div className="adm-kv__row">
              <dt>Mevcut moderasyon durumu</dt>
              <dd>{CONTENT_MODERATION_STATUS_LABEL[targetCurrent.moderationStatus]}</dd>
            </div>
          )}
        </dl>
        {isSelfSubmission && (
          <div className="adm-alert" role="status">
            <p>Bu gönderim sana ait. Yönetici olarak kendi içeriğin hakkında karar verebilirsin.</p>
          </div>
        )}
      </section>

      {/* EDIT diff section */}
      {submission.kind === 'EDIT' && (
        <section className="adm-panel" aria-label="Değişiklik karşılaştırması">
          <h2 className="adm-panel__title">Değişiklik karşılaştırması (Canlı ↔ Önerilen)</h2>
          <p className="adm-meta">
            Yayındaki sürüm onay verilene kadar korunur. Aşağıda değişen alanların karşılaştırması yer alır.
          </p>
          {diff.length === 0 ? (
            <p className="adm-meta">
              Metin alanlarında fark bulunmuyor. Görsel veya dosya değişiklikleri varsa aşağıdaki bölümlerde işaretlenir.
            </p>
          ) : (
            <ul className="adm-diff-list">
              {diff.map((change) => (
                <li key={change.field} className="adm-diff-item">
                  <p className="adm-diff-item__label">{change.label}</p>
                  <div className="adm-diff-cols">
                    <div className="adm-diff-col adm-diff-col--before">
                      <span className="adm-diff-col__tag">Canlı sürüm</span>
                      <p className="adm-diff-col__value">{formatDiffValue(change.field, change.before)}</p>
                    </div>
                    <div className="adm-diff-col adm-diff-col--after">
                      <span className="adm-diff-col__tag">Önerilen sürüm</span>
                      <p className="adm-diff-col__value">{formatDiffValue(change.field, change.after)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Full content context */}
      <section className="adm-panel" aria-label="İçerik ayrıntıları">
        <h2 className="adm-panel__title">
          {submission.kind === 'EDIT' ? 'Önerilen içeriğin tam görünümü' : 'Gönderilen içerik'}
        </h2>
        {isListing ? (
          <dl className="adm-kv">
            <div className="adm-kv__row">
              <dt>Başlık</dt>
              <dd>{listingSnap?.title ?? liveListing?.title ?? '—'}</dd>
            </div>
            <div className="adm-kv__row">
              <dt>Kategori</dt>
              <dd>
                {LISTING_CATEGORY_LABEL[listingSnap?.category ?? liveListing?.category ?? 'BOOK'] ??
                  listingSnap?.category ??
                  liveListing?.category ??
                  '—'}
              </dd>
            </div>
            <div className="adm-kv__row">
              <dt>Materyal tipi</dt>
              <dd>{LISTING_MATERIAL_TYPE_LABEL[displayMaterialType] ?? displayMaterialType}</dd>
            </div>
            <div className="adm-kv__row">
              <dt>Ders / Bölüm</dt>
              <dd>
                {liveListing?.courseCode
                  ? `${liveListing.courseCode} — ${liveListing.courseName ?? ''}`
                  : listingSnap?.courseId
                    ? listingSnap.courseId
                    : 'Belirtilmedi'}
                {liveListing?.departmentName ? ` (${liveListing.departmentName})` : ''}
              </dd>
            </div>
            <div className="adm-kv__row">
              <dt>Durum</dt>
              <dd>{displayCondition ? (LISTING_CONDITION_LABEL[displayCondition] ?? displayCondition) : '—'}</dd>
            </div>
            <div className="adm-kv__row">
              <dt>Paylaşım türü</dt>
              <dd>
                {LISTING_PRICE_MODE_LABEL[listingSnap?.priceMode ?? liveListing?.priceMode ?? ''] ??
                  listingSnap?.priceMode ??
                  liveListing?.priceMode ??
                  '—'}
              </dd>
            </div>
            {showRightsConfirmation && (
              <div className="adm-kv__row">
                <dt>Telif / paylaşım hakkı onayı</dt>
                <dd>
                  {liveListing?.rightsConfirmedAt ? formatDate(liveListing.rightsConfirmedAt) : 'Onaylanmadı'}
                </dd>
              </div>
            )}
            <div className="adm-kv__row">
              <dt>Açıklama</dt>
              <dd>
                <p className="adm-body-text">{listingSnap?.description ?? liveListing?.description ?? '—'}</p>
              </dd>
            </div>
          </dl>
        ) : (
          <dl className="adm-kv">
            <div className="adm-kv__row">
              <dt>Kategori</dt>
              <dd>{topicSnap?.categoryName ?? liveTopic?.categoryName ?? '—'}</dd>
            </div>
            <div className="adm-kv__row">
              <dt>Başlık</dt>
              <dd>{topicSnap?.title ?? liveTopic?.title ?? '—'}</dd>
            </div>
            <div className="adm-kv__row">
              <dt>İçerik</dt>
              <dd>
                <p className="adm-body-text">{topicSnap?.body ?? liveTopic?.body ?? '—'}</p>
              </dd>
            </div>
          </dl>
        )}

        {submission.kind === 'EDIT' && targetCurrent && (
          <details className="adm-details">
            <summary>Yayındaki mevcut içeriği göster</summary>
            <div className="adm-form">
              {liveListing ? (
                <dl className="adm-kv">
                  <div className="adm-kv__row">
                    <dt>Canlı başlık</dt>
                    <dd>{liveListing.title}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı kategori</dt>
                    <dd>{LISTING_CATEGORY_LABEL[liveListing.category] ?? liveListing.category}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı materyal tipi</dt>
                    <dd>{LISTING_MATERIAL_TYPE_LABEL[liveListing.materialType] ?? liveListing.materialType}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı durum</dt>
                    <dd>
                      {liveListing.condition
                        ? (LISTING_CONDITION_LABEL[liveListing.condition] ?? liveListing.condition)
                        : '—'}
                    </dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı paylaşım türü</dt>
                    <dd>{LISTING_PRICE_MODE_LABEL[liveListing.priceMode] ?? liveListing.priceMode}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı açıklama</dt>
                    <dd>
                      <p className="adm-body-text">{liveListing.description}</p>
                    </dd>
                  </div>
                </dl>
              ) : liveTopic ? (
                <dl className="adm-kv">
                  <div className="adm-kv__row">
                    <dt>Canlı kategori</dt>
                    <dd>{liveTopic.categoryName}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı başlık</dt>
                    <dd>{liveTopic.title}</dd>
                  </div>
                  <div className="adm-kv__row">
                    <dt>Canlı içerik</dt>
                    <dd>
                      <p className="adm-body-text">{liveTopic.body}</p>
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>
          </details>
        )}
      </section>

      {/* Listing images */}
      {isListing && (
        <section className="adm-panel" aria-label="İlan görselleri">
          <h2 className="adm-panel__title">İlan görselleri ({images.length})</h2>
          {images.length === 0 ? (
            <p className="adm-meta">Bu ilan için yüklenmiş görsel bulunmuyor.</p>
          ) : (
            <ul className="adm-images-grid">
              {images.map((img, index) => (
                <li key={img.id} className="adm-image-card">
                  {/* Staff-authorized listing image URL. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.imageUrl}
                    alt={`${displayTitle} görsel ${index + 1}`}
                    className="adm-image-card__img"
                  />
                  <div className="adm-image-card__meta">
                    <StatusBadge
                      label={IMAGE_REVISION_STATE_LABEL[img.revisionState]}
                      tone={IMAGE_REVISION_STATE_TONE[img.revisionState]}
                    />
                    <StatusBadge
                      label={IMAGE_MODERATION_STATUS_LABEL[img.moderationStatus]}
                      tone={IMAGE_MODERATION_STATUS_TONE[img.moderationStatus]}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Listing files */}
      {showFilesSection && (
        <section className="adm-panel" aria-label={isListing ? 'İlan dosyaları' : 'Konu ekleri'}>
          <h2 className="adm-panel__title">{isListing ? 'İlan dosyaları' : 'Konu ekleri'} ({files.length})</h2>
          {files.length === 0 ? (
            <p className="adm-meta">Bu ilan için yüklenmiş dosya bulunmuyor.</p>
          ) : (
            <ul className="adm-history-list">
              {files.map((file) => (
                <li key={file.id} className="adm-history-item">
                  <div className="adm-queue-card__badges">
                    <strong className="adm-break">{file.originalName}</strong>
                    <StatusBadge label={fileKindLabel(file.fileKind)} tone="neutral" />
                    <StatusBadge
                      label={IMAGE_REVISION_STATE_LABEL[file.revisionState]}
                      tone={IMAGE_REVISION_STATE_TONE[file.revisionState]}
                    />
                  </div>
                  <p className="adm-queue-card__meta">
                    <span>Boyut: {formatFileSize(file.sizeBytes)}</span>
                    <span>Tür: {file.mimeType}</span>
                  </p>
                  <div>
                    <a href={file.downloadUrl} download={file.originalName} className="adm-link">
                      Dosyayı indir
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Decision panel */}
      <SubmissionReview
        submissionId={submission.id}
        expectedRevision={submission.revision}
        target={submission.target}
        kind={submission.kind}
        decision={submission.decision}
        decidedBy={submission.decidedBy}
        decidedAtLabel={submission.decidedAt ? formatDate(submission.decidedAt) : null}
        reason={submission.reason}
        internalNote={submission.internalNote}
        queueHref={queueHref}
        queueLabel={queueLabel}
      />

      {/* Previous submissions & decision history */}
      <section className="adm-panel" aria-label="Gönderim ve karar geçmişi">
        <h2 className="adm-panel__title">Gönderim ve karar geçmişi ({history.length})</h2>
        {history.length === 0 ? (
          <p className="adm-meta">Geçmiş kaydı bulunmuyor.</p>
        ) : (
          <ul className="adm-history-list">
            {history.map((entry) => {
              const isCurrent = entry.id === submission.id;
              return (
                <li
                  key={entry.id}
                  className={isCurrent ? 'adm-history-item adm-history-item--current' : 'adm-history-item'}
                >
                  <div className="adm-queue-card__badges">
                    <strong>Revizyon #{entry.revision}</strong>
                    <StatusBadge label={SUBMISSION_KIND_LABEL[entry.kind]} tone={SUBMISSION_KIND_TONE[entry.kind]} />
                    <StatusBadge
                      label={SUBMISSION_DECISION_LABEL[entry.decision]}
                      tone={SUBMISSION_DECISION_TONE[entry.decision]}
                    />
                    {isCurrent && <StatusBadge label="Görüntülenen" tone="neutral" />}
                  </div>
                  <p className="adm-queue-card__meta">
                    <span>Gönderim: {formatDate(entry.submittedAt)}</span>
                    {entry.decidedAt && <span>Karar: {formatDate(entry.decidedAt)}</span>}
                    {entry.decidedBy && <span>İşlem yapan: {entry.decidedBy.displayName}</span>}
                  </p>
                  {entry.reason && (
                    <p className="adm-reason">
                      <strong>Gerekçe:</strong> {entry.reason}
                    </p>
                  )}
                  {entry.internalNote && (
                    <p className="adm-meta">
                      <strong>İç not:</strong> {entry.internalNote}
                    </p>
                  )}
                  {!isCurrent && (
                    <div>
                      <Link href={`/yonetim/onay/${entry.id}`} className="adm-link">
                        Bu revizyonu incele
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
