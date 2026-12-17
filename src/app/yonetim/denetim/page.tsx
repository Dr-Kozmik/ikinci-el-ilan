import { EmptyState } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { listAuditLog } from '@/features/admin/audit';
import {
  AUDIT_ACTION_LABEL,
  AUDIT_TARGET_LABEL,
  labelAuditAction,
  labelAuditTarget,
} from '@/features/admin/moderation-ui';
import { AdminHeader, FilterChips, Pager, formatDate } from '@/features/admin/ui';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from '@/lib/audit';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Denetim günlüğü | Yönetim' };

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { actor } = await requireStaff('/yonetim/denetim');
  const raw = await searchParams;
  const query = {
    action: singleParam(raw.action),
    targetType: singleParam(raw.targetType),
    targetId: singleParam(raw.targetId),
    cursor: singleParam(raw.cursor),
  };
  const page = await orNull(listAuditLog(actor, query as Parameters<typeof listAuditLog>[1]));
  return (
    <>
      <AdminHeader
        title="Denetim günlüğü"
        description="Tüm yönetim ve moderasyon işlem geçmişi. Kayıtlar değiştirilemez ve silinemez; dışa aktarma yoktur."
      />
      <FilterChips
        label="Hedef türü"
        basePath="/yonetim/denetim"
        param="targetType"
        current={query.targetType ?? ''}
        keep={{ action: query.action, targetId: query.targetId }}
        options={[
          { value: '', label: 'Tüm hedefler' },
          ...AUDIT_TARGET_TYPES.map((value) => ({ value, label: AUDIT_TARGET_LABEL[value] })),
        ]}
      />
      <FilterChips
        label="Eylem"
        basePath="/yonetim/denetim"
        param="action"
        current={query.action ?? ''}
        keep={{ targetType: query.targetType, targetId: query.targetId }}
        options={[
          { value: '', label: 'Tüm eylemler' },
          ...AUDIT_ACTIONS.map((value) => ({ value, label: AUDIT_ACTION_LABEL[value] })),
        ]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState
          title="Kayıt yok"
          description="Bu filtreyle eşleşen yönetim veya moderasyon eylemi bulunmuyor."
        />
      ) : (
        <table className="adm-table">
          <thead>
            <tr>
              <th scope="col">Zaman</th>
              <th scope="col">Eylem</th>
              <th scope="col">Yapan</th>
              <th scope="col">Hedef</th>
              <th scope="col">Gerekçe</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((entry) => (
              <tr key={entry.id}>
                <td data-label="Zaman">{formatDate(entry.createdAt)}</td>
                <td data-label="Eylem">{labelAuditAction(entry.action)}</td>
                <td data-label="Yapan">{entry.actor?.displayName ?? 'Operatör komutu'}</td>
                <td data-label="Hedef" className="adm-break">
                  {labelAuditTarget(entry.targetType)} · <code>{entry.targetId}</code>
                </td>
                <td data-label="Gerekçe">
                  <p className="adm-reason">{entry.reason ?? '—'}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && (
        <Pager
          basePath="/yonetim/denetim"
          params={{ action: query.action, targetType: query.targetType, targetId: query.targetId }}
          nextCursor={page.nextCursor}
        />
      )}
    </>
  );
}
