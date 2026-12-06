import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { DeletionActions } from '@/features/admin/client/deletion-actions';
import { listDeletionRequests } from '@/features/admin/deletion';
import { AdminHeader, FilterChips, ForbiddenNotice, Pager, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Silme talepleri | Yönetim' };

const STATUS = { OPEN: 'Açık', DONE: 'İşlendi', REJECTED: 'Reddedildi' } as const;

export default async function DeletionRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor, forbidden } = await requireStaff('/yonetim/silme-talepleri', 'ADMIN');
  if (forbidden) {
    return (
      <>
        <AdminHeader title="Hesap silme talepleri" />
        <ForbiddenNotice needs="Kişisel veri talepleri yalnızca yönetici hesaplarına açıktır." />
      </>
    );
  }
  const raw = await searchParams;
  const query = { status: singleParam(raw.status) ?? 'OPEN', cursor: singleParam(raw.cursor) };
  const page = await orNull(listDeletionRequests(actor, query as Parameters<typeof listDeletionRequests>[1]));
  return (
    <>
      <AdminHeader
        title="Hesap silme talepleri"
        description="Karar kaydı denetim günlüğüne yazılır. Verilerin silinmesi operatör tarafından elle yapılır."
      />
      <FilterChips
        label="Durum"
        basePath="/yonetim/silme-talepleri"
        param="status"
        current={query.status === 'OPEN' ? '' : query.status}
        options={[{ value: '', label: 'Açık' }, { value: 'DONE', label: 'İşlendi' }, { value: 'REJECTED', label: 'Reddedildi' }]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState title="Talep yok" description="Bu durumda hesap silme talebi bulunmuyor." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">Üye</th><th scope="col">Gerekçe</th><th scope="col">Talep</th><th scope="col">Durum</th><th scope="col">İşlem</th></tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <td data-label="Üye">{item.user.displayName}<span className="adm-meta adm-break">{item.user.email}</span></td>
                <td data-label="Gerekçe">{item.reason ?? '—'}</td>
                <td data-label="Talep">{formatDate(item.createdAt)}</td>
                <td data-label="Durum">
                  <StatusBadge label={STATUS[item.status]} tone={item.status === 'OPEN' ? 'attention' : 'neutral'} />
                  {item.resolvedBy && <span className="adm-meta">{item.resolvedBy.displayName}</span>}
                </td>
                <td data-label="İşlem">{item.status === 'OPEN' ? <DeletionActions id={item.id} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && <Pager basePath="/yonetim/silme-talepleri" params={{ status: query.status === 'OPEN' ? undefined : query.status }} nextCursor={page.nextCursor} />}
    </>
  );
}
