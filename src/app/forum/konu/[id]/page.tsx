import type { Metadata } from 'next';
import { EyeOff, Trash2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import { AsyncState, StatusBadge } from '@/components/ui';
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
    return (
      <>
        <Breadcrumb items={crumbs} />
        <AsyncState status="forbidden" title="Bu konu gizlendi" description={placeholderText('HIDDEN', 'topic')} headingLevel={1} />
      </>
    );
  }

  const posts = await listPosts(actor, topic.id, { limit: 20 });
  const readable = topic.body !== null;
  const replyHint = topic.locked ? 'Bu konu kilitli; yeni yanıt yazılamıyor.' : 'Bu konuya yanıt yazılamıyor.';
  return (
    <>
      <Breadcrumb items={crumbs} />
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
          <p className="forum-text">{topic.body}</p>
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
        canReply={guest ? topic.status === 'OPEN' : topic.permissions.reply}
        replyHint={replyHint}
      />
    </>
  );
}
