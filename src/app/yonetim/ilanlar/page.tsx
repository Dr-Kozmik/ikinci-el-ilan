import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { ListingActions } from '@/features/admin/client/listing-actions';
import { ADMIN_LISTING_STATUSES } from '@/features/admin/contracts';
import { listAdminListings } from '@/features/admin/listings';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'İlanlar | Yönetim' };

export default async function ListingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor } = await requireStaff('/yonetim/ilanlar');
  const raw = await searchParams;
  const query = { q: singleParam(raw.q), status: singleParam(raw.status), cursor: singleParam(raw.cursor) };
  const page = await orNull(listAdminListings(actor, query as Parameters<typeof listAdminListings>[1]));
  return (
    <>
      <AdminHeader title="İlanlar" description="Kampüsteki tüm ilanlar. Gizlenen ilanın sahibine bildirim gider." />
      <SearchForm basePath="/yonetim/ilanlar" q={query.q} placeholder="Başlık, satıcı adı veya e-posta" hidden={{ status: query.status }} />
      <FilterChips
        label="Durum"
        basePath="/yonetim/ilanlar"
        param="status"
        current={query.status ?? ''}
        keep={{ q: query.q }}
        options={[{ value: '', label: 'Tümü' }, ...ADMIN_LISTING_STATUSES.map((value) => ({ value, label: STATUS[value] }))]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState title="İlan bulunamadı" description="Aramayı veya durum filtresini değiştir." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">İlan</th><th scope="col">Satıcı</th><th scope="col">Durum</th><th scope="col">Rapor</th><th scope="col">Tarih</th><th scope="col">İşlem</th></tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <td data-label="İlan"><Link href={`/ilan/${item.id}`}>{item.title}</Link></td>
                <td data-label="Satıcı">{item.seller.displayName}</td>
                <td data-label="Durum"><StatusBadge status={item.status} /></td>
                <td data-label="Rapor">{item.activeReportCount > 0 ? `${item.activeReportCount} aktif` : '—'}</td>
                <td data-label="Tarih">{formatDate(item.createdAt)}</td>
                <td data-label="İşlem"><ListingActions id={item.id} status={item.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && <Pager basePath="/yonetim/ilanlar" params={{ q: query.q, status: query.status }} nextCursor={page.nextCursor} />}
    </>
  );
}

const STATUS: Record<(typeof ADMIN_LISTING_STATUSES)[number], string> = {
  ACTIVE: 'Yayında',
  RESERVED: 'Ayrıldı',
  SOLD: 'Teslim edildi',
  ARCHIVED: 'Arşiv',
  HIDDEN: 'Gizli',
  DRAFT: 'Taslak',
  DELETED: 'Sahibi sildi',
};
