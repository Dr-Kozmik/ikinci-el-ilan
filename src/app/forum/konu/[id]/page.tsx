import type { Metadata } from 'next';
import { EyeOff, Trash2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import { AsyncState, StatusBadge } from '@/components/ui';
import { AttachmentGallery } from '@/features/forum/client/attachment-gallery';
import { TopicActions } from '@/features/forum/client/topic-actions';
import { TopicThread } from '@/features/forum/client/topic-thread';
import { getForumPageViewer, loadTopic } from '@/features/forum/page-data';
import { placeholderText } from '@/features/forum/policy';
import { listPosts } from '@/features/forum/service';
import { Breadcrumb, formatDate } from '@/features/forum/ui';
import { guestLoginHref } from '@/features/forum/format';
import { isGuest } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const topic = await loadTopic((await params).id);
  return { title: topic?.title ?? 'Forum konusu' };
}

export default async function ForumTopicPage({ params }: Props) {
  const { id } = await params;
  const actor = await getForumPageViewer();
  const guest = isGuest(actor);
  const topic = await loadTopic(id);
  if (!topic) notFound();

  const hiddenForMember = topic.state === 'HIDDEN' && topic.body === null;
  const crumbs = [
    { href: '/forum', label: 'Forum' },
    { href: `/forum/${topic.category.slug}`, label: topic.category.name },
    { label: topic.title ?? 'Konu' },
  ];

  if (hiddenForMember) {
    if (topic.moderationStatus === 'REMOVED') {
      return (
        <>
          <Breadcrumb items={crumbs} />
          <section className="forum-mod-band forum-mod-band--removed" aria-label="Moderasyon durumu">
            <div className="forum-mod-band__head">
              <StatusBadge label="Yayından kaldırıldı" tone="negative" />
              <h1 className="forum-mod-band__title">Yayından kaldırıldı</h1>
            </div>
            {topic.removalReason ? (
              <p className="forum-mod-band__reason">
                <strong>Gerekçe:</strong> {topic.removalReason}
              </p>
            ) : (
              <p className="forum-mod-band__desc">{placeholderText('HIDDEN', 'topic')}</p>
            )}
          </section>
        </>
      );
    }
    return (
      <>
        <Breadcrumb items={crumbs} />
        <AsyncState status="forbidden" title="Bu konu gizlendi" description={placeholderText('HIDDEN', 'topic')} headingLevel={1} />
      </>
    );
  }

  const posts = await listPosts(actor, topic.id, { limit: 20 });
  const readable = topic.body !== null;
  const isApproved = topic.moderationStatus === 'APPROVED';
  const replyHint = !isApproved
    ? 'Konu yönetici onayından geçmeden yanıt yazılamaz.'
    : topic.locked
      ? 'Bu konu kilitli; yeni yanıt yazılamıyor.'
      : 'Bu konuya yanıt yazılamıyor.';

  const showPendingBand = topic.moderationStatus === 'PENDING';
  const showRejectedBand = topic.moderationStatus === 'REJECTED';
  const showRemovedBand = topic.moderationStatus === 'REMOVED';
  const showPendingEditBand = isApproved && Boolean(topic.pendingEdit);

  return (
    <>
      <Breadcrumb items={crumbs} />
      {showPendingBand && (
        <section role="status" className="forum-mod-band forum-mod-band--pending" aria-label="Moderasyon durumu">
          <div className="forum-mod-band__head">
            <StatusBadge label="İnceleniyor" tone="attention" />
            <h2 className="forum-mod-band__title">İnceleniyor</h2>
          </div>
          <p className="forum-mod-band__desc">
            Konun incelemeye alındı. Yönetici onayından sonra yayınlanacak. Onaylanana kadar diğer üyeler göremez ve yanıt yazamaz.
          </p>
        </section>
      )}
      {showRejectedBand && (
        <section role="status" className="forum-mod-band forum-mod-band--rejected" aria-label="Moderasyon durumu">
          <div className="forum-mod-band__head">
            <StatusBadge label="Reddedildi" tone="negative" />
            <h2 className="forum-mod-band__title">Reddedildi</h2>
          </div>
          {topic.rejectionReason && (
            <p className="forum-mod-band__reason">
              <strong>Gerekçe:</strong> {topic.rejectionReason}
            </p>
          )}
          <p className="forum-mod-band__desc">Konunu aşağıdan düzenleyip yeniden onaya gönderebilirsin.</p>
        </section>
      )}
      {showRemovedBand && (
        <section role="status" className="forum-mod-band forum-mod-band--removed" aria-label="Moderasyon durumu">
          <div className="forum-mod-band__head">
            <StatusBadge label="Yayından kaldırıldı" tone="negative" />
            <h2 className="forum-mod-band__title">Yayından kaldırıldı</h2>
          </div>
          {topic.removalReason && (
            <p className="forum-mod-band__reason">
              <strong>Gerekçe:</strong> {topic.removalReason}
            </p>
          )}
        </section>
      )}
      {showPendingEditBand && topic.pendingEdit && (
        <section role="status" className="forum-mod-band forum-mod-band--edit" aria-label="Bekleyen düzenleme">
          <div className="forum-mod-band__head">
            <StatusBadge label="Bekleyen düzenleme" tone="attention" />
            <h2 className="forum-mod-band__title">Bekleyen düzenleme</h2>
          </div>
          <p className="forum-mod-band__desc">
            Düzenlemen yönetici onayı bekliyor. Onaylanana kadar konun mevcut haliyle yayında kalır.
          </p>
          <details className="forum-mod-band__preview">
            <summary>Önerilen düzenlemeyi görüntüle</summary>
            <div className="forum-mod-band__preview-content">
              <p className="forum-mod-band__preview-title">{topic.pendingEdit.title}</p>
              <p className="forum-text">{topic.pendingEdit.body}</p>
            </div>
          </details>
        </section>
      )}
      <article className="forum-topic-view">
        <header>
          <h1 className="forum-title">{readable ? topic.title : placeholderText(topic.state, 'topic')}</h1>
          <p className="forum-topic__meta">
            {topic.author && <span>{topic.author.displayName}</span>}
            <time dateTime={topic.createdAt}>{formatDate(topic.createdAt)}</time>
            {topic.edited && <span className="forum-post__edited">düzenlendi</span>}
            {topic.pinned && <StatusBadge label="Sabit" tone="positive" />}
            {topic.locked && <StatusBadge label="Kilitli" tone="attention" />}
            {topic.status === 'HIDDEN' && <StatusBadge label="Gizlendi" tone="negative" />}
            {topic.status === 'DELETED' && <StatusBadge label="Silindi" tone="neutral" />}
          </p>
        </header>
        {readable ? (
          <>
            <p className="forum-text">{topic.body}</p>
            {(topic.attachments?.length ?? 0) > 0 && (
              <AttachmentGallery
                attachments={topic.attachments ?? []}
                isGuest={guest}
                returnPath={`/forum/konu/${topic.id}`}
                label="Konu ekleri"
              />
            )}
          </>
        ) : (
          <p className="forum-placeholder">
            {topic.state === 'DELETED' ? <Trash2 size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
            {placeholderText(topic.state, 'topic')}
          </p>
        )}
        {!guest && <TopicActions topic={topic} />}
      </article>
      <TopicThread
        topicId={topic.id}
        initial={posts}
        viewerKind={guest ? 'guest' : 'member'}
        loginHref={guest ? guestLoginHref(`/forum/konu/${topic.id}`) : undefined}
        canReply={isApproved && (guest ? topic.status === 'OPEN' : topic.permissions.reply)}
        replyHint={replyHint}
      />
    </>
  );
}
