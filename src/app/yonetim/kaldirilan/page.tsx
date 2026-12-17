import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { listRemovedContent } from '@/features/admin/moderation-removed';
import { REMOVE_TARGET_LABEL } from '@/features/admin/moderation-ui';
import { AdminHeader, FilterChips, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Kaldırılanlar | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function RemovedContentPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/kaldirilan');
  const raw = await searchParams;
  const query = {
    target: singleParam(raw.target),
    q: singleParam(raw.q),
  };

  const result = await orNull(listRemovedContent(actor, query));

  return (
    <>
      <AdminHeader
        title="Kaldırılanlar"
        description="Yayından kaldırılmış veya gizlenmiş ilanlar, forum konuları ve forum yanıtları."
      />

      <SearchForm
        basePath="/yonetim/kaldirilan"
        q={query.q}
        placeholder="Başlık, içerik, kullanıcı adı veya e-posta"
        hidden={{ target: query.target }}
      />

      <FilterChips
        label="İçerik türü"
        basePath="/yonetim/kaldirilan"
        param="target"
        current={query.target ?? ''}
        keep={{ q: query.q }}
        options={[
          { value: '', label: 'Tümü' },
          { value: 'LISTING', label: 'İlanlar' },
          { value: 'FORUM_TOPIC', label: 'Forum konuları' },
          { value: 'FORUM_POST', label: 'Forum yanıtları' },
        ]}
      />

      {!result ? (
        <EmptyState
          title="Filtre geçersiz"
          description="Adres çubuğundaki filtre tanınmadı. Filtreleri sıfırlayıp tekrar dene."
        />
      ) : result.items.length === 0 ? (
        <EmptyState
          title="Kaldırılan içerik yok"
          description="Bu filtreyle eşleşen yayından kaldırılmış içerik bulunmuyor."
        />
      ) : (
        <table className="adm-table">
          <thead>
            <tr>
              <th scope="col">Tür</th>
              <th scope="col">İçerik</th>
              <th scope="col">Sahip</th>
              <th scope="col">Kaldırma gerekçesi</th>
              <th scope="col">Kaldıran</th>
              <th scope="col">Tarih</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((item) => (
              <tr key={`${item.target}:${item.id}`}>
                <td data-label="Tür">
                  <StatusBadge label={REMOVE_TARGET_LABEL[item.target]} tone="negative" />
                </td>
                <td data-label="İçerik">
                  {item.target === 'LISTING' ? (
                    <Link href={`/ilan/${item.id}`}>{item.title}</Link>
                  ) : item.target === 'FORUM_TOPIC' ? (
                    <Link href={`/forum/konu/${item.id}`}>{item.title}</Link>
                  ) : item.parentTopicId ? (
                    <>
                      <Link href={`/forum/konu/${item.parentTopicId}`}>{item.title}</Link>
                      {item.excerpt && <p className="adm-reason">{item.excerpt}</p>}
                    </>
                  ) : (
                    <>
                      <span>{item.title}</span>
                      {item.excerpt && <p className="adm-reason">{item.excerpt}</p>}
                    </>
                  )}
                </td>
                <td data-label="Sahip">{item.author.displayName}</td>
                <td data-label="Kaldırma gerekçesi">
                  <p className="adm-reason">{item.reason ?? '—'}</p>
                </td>
                <td data-label="Kaldıran">{item.removedBy?.displayName ?? '—'}</td>
                <td data-label="Tarih">{formatDate(item.removedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
