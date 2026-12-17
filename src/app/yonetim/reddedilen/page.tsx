import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { listModerationQueue } from '@/features/admin/moderation-queue';
import {
  MODERATION_TARGET_LABEL,
  SUBMISSION_KIND_LABEL,
  SUBMISSION_KIND_TONE,
} from '@/features/admin/moderation-ui';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reddedilenler | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function RejectedSubmissionsPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/reddedilen');
  const raw = await searchParams;
  const sort = singleParam(raw.sort) ?? 'newest';
  const query = {
    target: singleParam(raw.target),
    decision: 'REJECTED' as const,
    q: singleParam(raw.q),
    sort,
    cursor: singleParam(raw.cursor),
  };

  const page = await orNull(
    listModerationQueue(actor, query as Parameters<typeof listModerationQueue>[1]),
  );

  const keepSort = sort === 'newest' ? undefined : sort;
  const pagerParams = { target: query.target, q: query.q, sort: keepSort };

  return (
    <>
      <AdminHeader
        title="Reddedilenler"
        description="Reddedilen ilan ve forum konusu gönderimleri ile kullanıcılara bildirilen ret gerekçeleri."
      />

      <SearchForm
        basePath="/yonetim/reddedilen"
        q={query.q}
        placeholder="Başlık, içerik, kullanıcı adı veya e-posta"
        hidden={{ target: query.target, sort: keepSort }}
      />

      <FilterChips
        label="İçerik türü"
        basePath="/yonetim/reddedilen"
        param="target"
        current={query.target ?? ''}
        keep={{ q: query.q, sort: keepSort }}
        options={[
          { value: '', label: 'Tümü' },
          { value: 'LISTING', label: 'İlanlar' },
          { value: 'FORUM_TOPIC', label: 'Forum konuları' },
        ]}
      />

      <FilterChips
        label="Sıralama"
        basePath="/yonetim/reddedilen"
        param="sort"
        current={sort === 'oldest' ? 'oldest' : ''}
        keep={{ target: query.target, q: query.q }}
        options={[
          { value: '', label: 'En yeni önce' },
          { value: 'oldest', label: 'En eski önce' },
        ]}
      />

      {!page ? (
        <EmptyState
          title="Filtre geçersiz"
          description="Adres çubuğundaki filtre tanınmadı. Filtreleri sıfırlayıp tekrar dene."
        />
      ) : page.items.length === 0 ? (
        <EmptyState
          title="Reddedilen gönderim yok"
          description="Reddedilen ilan ve forum konuları burada listelenir."
        />
      ) : (
        <table className="adm-table">
          <thead>
            <tr>
              <th scope="col">İçerik</th>
              <th scope="col">Tür</th>
              <th scope="col">Gönderen</th>
              <th scope="col">Ret gerekçesi</th>
              <th scope="col">Reddeden</th>
              <th scope="col">Tarih</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <td data-label="İçerik">
                  <Link href={`/yonetim/onay/${item.id}`}>{item.title || 'Başlıksız içerik'}</Link>
                  <span className="adm-meta">Revizyon #{item.revision}</span>
                </td>
                <td data-label="Tür">
                  <StatusBadge label={MODERATION_TARGET_LABEL[item.target]} tone="neutral" />
                  <StatusBadge
                    label={SUBMISSION_KIND_LABEL[item.kind]}
                    tone={SUBMISSION_KIND_TONE[item.kind]}
                  />
                </td>
                <td data-label="Gönderen">{item.author.displayName}</td>
                <td data-label="Ret gerekçesi">
                  <p className="adm-reason">{item.reason ?? '—'}</p>
                </td>
                <td data-label="Reddeden">{item.decidedBy?.displayName ?? '—'}</td>
                <td data-label="Tarih">
                  {item.decidedAt ? formatDate(item.decidedAt) : formatDate(item.submittedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {page && <Pager basePath="/yonetim/reddedilen" params={pagerParams} nextCursor={page.nextCursor} />}
    </>
  );
}
