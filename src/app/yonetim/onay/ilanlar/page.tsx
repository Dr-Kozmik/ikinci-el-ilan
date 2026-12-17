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
export const metadata = { title: 'İlan onayları | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ListingApprovalsPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/onay/ilanlar');
  const raw = await searchParams;
  const sort = singleParam(raw.sort) ?? 'oldest';
  const query = {
    target: 'LISTING' as const,
    decision: 'PENDING' as const,
    q: singleParam(raw.q),
    categoryId: singleParam(raw.categoryId),
    departmentId: singleParam(raw.departmentId),
    sort,
    cursor: singleParam(raw.cursor),
  };

  const [page, departments] = await Promise.all([
    orNull(listModerationQueue(actor, query)),
    db.department.findMany({
      where: { universityId: actor.universityId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true },
    }),
  ]);

  const keepSort = sort === 'oldest' ? undefined : sort;
  const pagerParams = {
    q: query.q,
    categoryId: query.categoryId,
    departmentId: query.departmentId,
    sort: keepSort,
  };

  return (
    <>
      <AdminHeader
        title="İlan onayları"
        description="Onay bekleyen yeni ilanlar ve yayındaki ilanların bekleyen düzenleme önerileri. Varsayılan sıralama en eskiden yeniye doğrudur."
      />

      <SearchForm
        basePath="/yonetim/onay/ilanlar"
        q={query.q}
        placeholder="İlan başlığı, açıklama, satıcı adı veya e-posta"
        hidden={{ categoryId: query.categoryId, departmentId: query.departmentId, sort: keepSort }}
      />

      <FilterChips
        label="Kategori"
        basePath="/yonetim/onay/ilanlar"
        param="categoryId"
        current={query.categoryId ?? ''}
        keep={{ q: query.q, departmentId: query.departmentId, sort: keepSort }}
        options={[
          { value: '', label: 'Tümü' },
          { value: 'BOOK', label: 'Ders kitabı' },
        ]}
      />

      <FilterChips
        label="Sıralama"
        basePath="/yonetim/onay/ilanlar"
        param="sort"
        current={sort === 'newest' ? 'newest' : ''}
        keep={{ q: query.q, categoryId: query.categoryId, departmentId: query.departmentId }}
        options={[
          { value: '', label: 'En eski önce' },
          { value: 'newest', label: 'En yeni önce' },
        ]}
      />

      {departments.length > 0 && (
        <form action="/yonetim/onay/ilanlar" method="get" className="adm-filter-form">
          {query.q && <input type="hidden" name="q" value={query.q} />}
          {query.categoryId && <input type="hidden" name="categoryId" value={query.categoryId} />}
          {keepSort && <input type="hidden" name="sort" value={keepSort} />}
          <div className="campus-field">
            <label className="campus-field__label" htmlFor="adm-dept-filter">
              Bölüm filtresi
            </label>
            <select
              id="adm-dept-filter"
              name="departmentId"
              defaultValue={query.departmentId ?? ''}
              className="campus-input"
            >
              <option value="">Tüm bölümler</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="campus-button campus-button--secondary campus-button--md">
            Filtrele
          </button>
          {query.departmentId && (
            <Link
              href={
                new URLSearchParams(
                  Object.entries({ q: query.q, categoryId: query.categoryId, sort: keepSort }).filter(
                    (entry): entry is [string, string] => Boolean(entry[1]),
                  ),
                ).toString()
                  ? `/yonetim/onay/ilanlar?${new URLSearchParams(
                      Object.entries({ q: query.q, categoryId: query.categoryId, sort: keepSort }).filter(
                        (entry): entry is [string, string] => Boolean(entry[1]),
                      ),
                    ).toString()}`
                  : '/yonetim/onay/ilanlar'
              }
              className="campus-button campus-button--ghost campus-button--md"
            >
              Temizle
            </Link>
          )}
        </form>
      )}

      {!page ? (
        <EmptyState
          title="Filtre geçersiz"
          description="Adres çubuğundaki filtre tanınmadı. Filtreleri sıfırlayıp tekrar dene."
        />
      ) : page.items.length === 0 ? (
        <EmptyState
          title="Onay bekleyen ilan yok"
          description="Yeni ilan veya düzenleme gönderimleri geldiğinde burada listelenir."
        />
      ) : (
        <ul className="adm-queue-list">
          {page.items.map((item) => (
            <li
              key={item.id}
              className={
                item.thumbnailUrl
                  ? 'adm-queue-card adm-queue-card--with-thumb'
                  : 'adm-queue-card adm-queue-card--no-thumb'
              }
            >
              {item.thumbnailUrl && (
                /* Private moderation image served only to owner and staff. */
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={item.thumbnailUrl}
                  alt={`${item.title} ilan görseli`}
                  className="adm-queue-card__thumb"
                />
              )}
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
                  <Link href={`/yonetim/onay/${item.id}`}>{item.title || 'Başlıksız ilan'}</Link>
                </h2>
                <p className="adm-queue-card__meta">
                  <span>Gönderen: {item.author.displayName}</span>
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

      {page && <Pager basePath="/yonetim/onay/ilanlar" params={pagerParams} nextCursor={page.nextCursor} />}
    </>
  );
}
