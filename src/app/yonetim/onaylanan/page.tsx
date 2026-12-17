import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { RemoveContentAction } from '@/features/admin/client/remove-content-action';
import { listModerationQueue } from '@/features/admin/moderation-queue';
import { getLiveModerationTargetKeys } from '@/features/admin/moderation-removed';
import {
  MODERATION_TARGET_LABEL,
  SUBMISSION_KIND_LABEL,
  SUBMISSION_KIND_TONE,
} from '@/features/admin/moderation-ui';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Onaylananlar | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ApprovedSubmissionsPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/onaylanan');
  const raw = await searchParams;
  const sort = singleParam(raw.sort) ?? 'newest';
  const query = {
    target: singleParam(raw.target),
    decision: 'APPROVED' as const,
    q: singleParam(raw.q),
    sort,
    cursor: singleParam(raw.cursor),
  };

  const page = await orNull(
    listModerationQueue(actor, query as Parameters<typeof listModerationQueue>[1]),
  );

  const liveTargets =
    page && page.items.length > 0
      ? await getLiveModerationTargetKeys(
          actor,
          page.items.map((item) => ({ target: item.target, targetId: item.targetId })),
        )
      : new Set<string>();

  const keepSort = sort === 'newest' ? undefined : sort;
  const pagerParams = { target: query.target, q: query.q, sort: keepSort };

  return (
    <>
      <AdminHeader
        title="Onaylananlar"
        description="Onaylanmış ilan ve forum konusu gönderimleri. Hâlâ yayında olan içerikleri gerekçe belirterek yayından kaldırabilirsin."
      />

      <SearchForm
        basePath="/yonetim/onaylanan"
        q={query.q}
        placeholder="Başlık, içerik, kullanıcı adı veya e-posta"
        hidden={{ target: query.target, sort: keepSort }}
      />

      <FilterChips
        label="İçerik türü"
        basePath="/yonetim/onaylanan"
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
        basePath="/yonetim/onaylanan"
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
          title="Onaylanan gönderim yok"
          description="Onaylanan ilan ve forum konuları burada listelenir."
        />
      ) : (
        <table className="adm-table">
          <thead>
            <tr>
              <th scope="col">İçerik</th>
              <th scope="col">Tür</th>
              <th scope="col">Gönderen</th>
              <th scope="col">Onaylayan</th>
              <th scope="col">Onay tarihi</th>
              <th scope="col">İşlem</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => {
              const isLive = liveTargets.has(`${item.target}:${item.targetId}`);
              return (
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
                  <td data-label="Onaylayan">{item.decidedBy?.displayName ?? '—'}</td>
                  <td data-label="Onay tarihi">
                    {item.decidedAt ? formatDate(item.decidedAt) : formatDate(item.submittedAt)}
                  </td>
                  <td data-label="İşlem">
                    <div className="adm-stack">
                      <Link href={`/yonetim/onay/${item.id}`}>İnceleme kaydı</Link>
                      {isLive ? (
                        <RemoveContentAction
                          target={item.target}
                          id={item.targetId}
                          label="Yayından kaldır"
                        />
                      ) : (
                        <StatusBadge label="Yayında değil" tone="neutral" />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {page && <Pager basePath="/yonetim/onaylanan" params={pagerParams} nextCursor={page.nextCursor} />}
    </>
  );
}
