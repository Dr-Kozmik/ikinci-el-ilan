import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { TopicActions } from '@/features/admin/client/forum-actions';
import { listAdminForumTopics } from '@/features/admin/forum';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Forum | Yönetim' };

const STATUS = { OPEN: 'Açık', LOCKED: 'Kilitli', HIDDEN: 'Gizli', DELETED: 'Silinmiş' } as const;
const TONE = { OPEN: 'positive', LOCKED: 'attention', HIDDEN: 'negative', DELETED: 'neutral' } as const;

export default async function ForumAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor } = await requireStaff('/yonetim/forum');
  const raw = await searchParams;
  const query = { q: singleParam(raw.q), status: singleParam(raw.status), cursor: singleParam(raw.cursor) };
  const page = await orNull(listAdminForumTopics(actor, query as Parameters<typeof listAdminForumTopics>[1]));
  return (
    <>
      <AdminHeader
        title="Forum moderasyonu"
        description="Konuları kilitle, sabitle veya gizle. Raporlanan içerik için Raporlar sayfasını da kullanabilirsin."
        actions={<Link href="/yonetim/raporlar?targetType=FORUM_TOPIC" className="adm-link">Raporlanan konular</Link>}
      />
      <SearchForm basePath="/yonetim/forum" q={query.q} placeholder="Başlık veya metin" hidden={{ status: query.status }} />
      <FilterChips
        label="Durum"
        basePath="/yonetim/forum"
        param="status"
        current={query.status ?? ''}
        keep={{ q: query.q }}
        options={[{ value: '', label: 'Tümü' }, ...Object.entries(STATUS).map(([value, label]) => ({ value, label }))]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState title="Konu bulunamadı" description="Aramayı veya durum filtresini değiştir." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">Konu</th><th scope="col">Yazar</th><th scope="col">Durum</th><th scope="col">Yanıt</th><th scope="col">Rapor</th><th scope="col">Tarih</th><th scope="col">İşlem</th></tr>
          </thead>
          <tbody>
            {page.items.map((topic) => (
              <tr key={topic.id}>
                <td data-label="Konu">
                  <Link href={`/yonetim/forum/${topic.id}`}>{topic.title}</Link>
                  <span className="adm-meta">{topic.category.name}</span>
                </td>
                <td data-label="Yazar">{topic.author.displayName}</td>
                <td data-label="Durum">
                  <StatusBadge label={STATUS[topic.status]} tone={TONE[topic.status]} />
                  {topic.pinned && <StatusBadge label="Sabit" />}
                </td>
                <td data-label="Yanıt">{topic.postCount}</td>
                <td data-label="Rapor">{topic.activeReportCount > 0 ? `${topic.activeReportCount} aktif` : '—'}</td>
                <td data-label="Tarih">{formatDate(topic.createdAt)}</td>
                <td data-label="İşlem"><TopicActions id={topic.id} status={topic.status} pinned={topic.pinned} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && <Pager basePath="/yonetim/forum" params={{ q: query.q, status: query.status }} nextCursor={page.nextCursor} />}
    </>
  );
}
