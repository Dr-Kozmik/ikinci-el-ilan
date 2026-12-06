import { EmptyState } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from '@/lib/audit';
import { listAuditLog } from '@/features/admin/audit';
import { AdminHeader, FilterChips, Pager, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Denetim günlüğü | Yönetim' };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor } = await requireStaff('/yonetim/denetim');
  const raw = await searchParams;
  const query = { action: singleParam(raw.action), targetType: singleParam(raw.targetType), targetId: singleParam(raw.targetId), cursor: singleParam(raw.cursor) };
  const page = await orNull(listAuditLog(actor, query as Parameters<typeof listAuditLog>[1]));
  return (
    <>
      <AdminHeader title="Denetim günlüğü" description="Tüm yönetim eylemleri. Kayıtlar değiştirilemez ve silinemez; dışa aktarma yoktur." />
      <FilterChips
        label="Hedef türü"
        basePath="/yonetim/denetim"
        param="targetType"
        current={query.targetType ?? ''}
        keep={{ action: query.action, targetId: query.targetId }}
        options={[{ value: '', label: 'Tüm hedefler' }, ...AUDIT_TARGET_TYPES.map((value) => ({ value, label: value }))]}
      />
      <FilterChips
        label="Eylem"
        basePath="/yonetim/denetim"
        param="action"
        current={query.action ?? ''}
        keep={{ targetType: query.targetType, targetId: query.targetId }}
        options={[{ value: '', label: 'Tüm eylemler' }, ...AUDIT_ACTIONS.map((value) => ({ value, label: value }))]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState title="Kayıt yok" description="Bu filtreyle eşleşen yönetim eylemi bulunmuyor." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">Zaman</th><th scope="col">Eylem</th><th scope="col">Yapan</th><th scope="col">Hedef</th><th scope="col">Gerekçe</th></tr>
          </thead>
          <tbody>
            {page.items.map((entry) => (
              <tr key={entry.id}>
                <td data-label="Zaman">{formatDate(entry.createdAt)}</td>
                <td data-label="Eylem"><code>{entry.action}</code></td>
                <td data-label="Yapan">{entry.actor?.displayName ?? 'Operatör komutu'}</td>
                <td data-label="Hedef" className="adm-break">{entry.targetType} · {entry.targetId}</td>
                <td data-label="Gerekçe">{entry.reason ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && <Pager basePath="/yonetim/denetim" params={{ action: query.action, targetType: query.targetType, targetId: query.targetId }} nextCursor={page.nextCursor} />}
    </>
  );
}
