import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { requireStaff, singleParam } from '@/features/admin/access';
import { PostActions, TopicActions } from '@/features/admin/client/forum-actions';
import { getAdminForumTopic } from '@/features/admin/forum';
import { AdminHeader, Pager, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Konu | Yönetim' };

const STATUS = { OPEN: 'Açık', LOCKED: 'Kilitli', HIDDEN: 'Gizli', DELETED: 'Silinmiş', VISIBLE: 'Görünür' } as const;

export default async function TopicAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ topicId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { topicId } = await params;
  const { actor } = await requireStaff(`/yonetim/forum/${topicId}`);
  const topic = await getAdminForumTopic(actor, topicId, singleParam((await searchParams).cursor));
  return (
    <>
      <AdminHeader
        title={topic.title}
        description={`${topic.category.name} · ${topic.author.displayName} · ${formatDate(topic.createdAt)}`}
        actions={<Link href="/yonetim/forum" className="adm-link">Tüm konular</Link>}
      />
      <div className="adm-card">
        <div className="adm-card__top">
          <StatusBadge label={STATUS[topic.status]} />
          {topic.pinned && <StatusBadge label="Sabit" />}
        </div>
        <p className="adm-reason">{topic.body}</p>
        <TopicActions id={topic.id} status={topic.status} pinned={topic.pinned} />
      </div>
      <h2 className="adm-h2">Yanıtlar</h2>
      {topic.posts.items.length === 0 ? (
        <EmptyState title="Yanıt yok" description="Bu konuya henüz yanıt yazılmamış." />
      ) : (
        <div className="adm-cards">
          {topic.posts.items.map((post) => (
            <article key={post.id} className="adm-card" id={`yanit-${post.id}`}>
              <div className="adm-card__top">
                <StatusBadge label={STATUS[post.status]} tone={post.status === 'HIDDEN' ? 'negative' : 'neutral'} />
                {post.activeReportCount > 0 && <StatusBadge label={`${post.activeReportCount} aktif rapor`} tone="attention" />}
                <span className="adm-meta">{post.author.displayName} · {formatDate(post.createdAt)}</span>
              </div>
              <p className="adm-reason">{post.excerpt}</p>
              <PostActions id={post.id} status={post.status} />
            </article>
          ))}
        </div>
      )}
      <Pager basePath={`/yonetim/forum/${topic.id}`} params={{}} nextCursor={topic.posts.nextCursor} />
    </>
  );
}
