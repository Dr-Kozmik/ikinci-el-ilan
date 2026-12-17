import Link from 'next/link';
import { ButtonLink, EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { listModerationQueue } from '@/features/admin/moderation-queue';
import {
  SUBMISSION_KIND_LABEL,
  SUBMISSION_KIND_TONE,
  formatWaitingDuration,
} from '@/features/admin/moderation-ui';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Forum onayları | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ForumApprovalsPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/onay/forum');
  const raw = await searchParams;
  const sort = singleParam(raw.sort) ?? 'oldest';
  const query = {
    target: 'FORUM_TOPIC' as const,
    decision: 'PENDING' as const,
    q: singleParam(raw.q),
    categoryId: singleParam(raw.categoryId),
    sort,
    cursor: singleParam(raw.cursor),
  };

  const [page, categories] = await Promise.all([
    orNull(listModerationQueue(actor, query)),
    db.forumCategory.findMany({
      where: { universityId: actor.universityId, archivedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true },
    }),
  ]);

  const keepSort = sort === 'oldest' ? undefined : sort;
  const pagerParams = {
    q: query.q,
    categoryId: query.categoryId,
    sort: keepSort,
  };

  return (
    <>
      <AdminHeader
        title="Forum onayları"
        description="Onay bekleyen yeni forum konuları ve yayındaki konuların önemli düzenleme önerileri."
      />

      <SearchForm
        basePath="/yonetim/onay/forum"
        q={query.q}
        placeholder="Konu başlığı, içerik, yazar adı veya e-posta"
        hidden={{ categoryId: query.categoryId, sort: keepSort }}
      />

      <FilterChips
        label="Forum kategorisi"
        basePath="/yonetim/onay/forum"
        param="categoryId"
        current={query.categoryId ?? ''}
        keep={{ q: query.q, sort: keepSort }}
        options={[
          { value: '', label: 'Tüm kategoriler' },
          ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
        ]}
      />

      <FilterChips
        label="Sıralama"
        basePath="/yonetim/onay/forum"
        param="sort"
        current={sort === 'newest' ? 'newest' : ''}
        keep={{ q: query.q, categoryId: query.categoryId }}
        options={[
          { value: '', label: 'En eski önce' },
          { value: 'newest', label: 'En yeni önce' },
        ]}
      />

      {!page ? (
        <EmptyState
          title="Filtre geçersiz"
          description="Adres çubuğundaki filtre tanınmadı. Filtreleri sıfırlayıp tekrar dene."
        />
      ) : page.items.length === 0 ? (
        <EmptyState
          title="Onay bekleyen forum konusu yok"
          description="Yeni konu veya düzenleme gönderimleri geldiğinde burada listelenir."
        />
      ) : (
        <ul className="adm-queue-list">
          {page.items.map((item) => (
            <li key={item.id} className="adm-queue-card adm-queue-card--no-thumb">
              <div className="adm-queue-card__body">
                <div className="adm-queue-card__badges">
                  <StatusBadge
                    label={SUBMISSION_KIND_LABEL[item.kind]}
                    tone={SUBMISSION_KIND_TONE[item.kind]}
                  />
                  <StatusBadge label={`Revizyon #${item.revision}`} tone="neutral" />
                  <StatusBadge
                    label={item.author.emailVerified ? 'E-posta doğrulandı' : 'Doğrulanmadı'}
                    tone={item.author.emailVerified ? 'positive' : 'negative'}
                  />
                </div>
                <h2 className="adm-card__title">
                  <Link href={`/yonetim/onay/${item.id}`}>{item.title || 'Başlıksız konu'}</Link>
                </h2>
                <p className="adm-queue-card__meta">
                  <span>Yazar: {item.author.displayName}</span>
                  <span>Gönderim: {formatDate(item.submittedAt)}</span>
                  <span>Bekleme: {formatWaitingDuration(item.waitingMs)}</span>
                </p>
              </div>
              <div className="adm-queue-card__actions">
                <ButtonLink href={`/yonetim/onay/${item.id}`} variant="forest">
                  İncele
                </ButtonLink>
              </div>
            </li>
          ))}
        </ul>
      )}

      {page && <Pager basePath="/yonetim/onay/forum" params={pagerParams} nextCursor={page.nextCursor} />}
    </>
  );
}
