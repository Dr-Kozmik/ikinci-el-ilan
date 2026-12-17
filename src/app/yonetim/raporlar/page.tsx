import { EmptyState } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { ReportCard } from '@/features/admin/client/report-card';
import { listAdminReports } from '@/features/admin/reports';
import { AdminHeader, FilterChips, Pager } from '@/features/admin/ui';
import { REPORT_STATUS_LABEL } from '@/features/moderation/contracts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Raporlar | Yönetim' };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TARGET_TABS = [
  { value: '', label: 'Tümü' },
  { value: 'LISTING', label: 'İlan' },
  { value: 'FORUM_TOPIC', label: 'Forum konusu' },
  { value: 'FORUM_POST', label: 'Forum yanıtı' },
  { value: 'CONVERSATION', label: 'Konuşma' },
  { value: 'USER', label: 'Kullanıcı' },
];

export default async function ReportsPage({ searchParams }: { searchParams: Search }) {
  const { actor } = await requireStaff('/yonetim/raporlar');
  const raw = await searchParams;
  const query = {
    status: singleParam(raw.status) ?? 'ACTIVE',
    targetType: singleParam(raw.targetType),
    assignee: singleParam(raw.assignee),
    cursor: singleParam(raw.cursor),
  };
  const page = await orNull(listAdminReports(actor, query as Parameters<typeof listAdminReports>[1]));
  const keep = {
    status: query.status === 'ACTIVE' ? undefined : query.status,
    targetType: query.targetType,
    assignee: query.assignee,
  };
  return (
    <>
      <AdminHeader
        title="Raporlar"
        description="Aktif raporlar en eskiden yeniye sıralanır. İlan, forum konusu ve forum yanıtı şikâyetlerini ayrı sekmelerden izleyebilirsin."
      />
      <FilterChips
        label="Hedef türü"
        basePath="/yonetim/raporlar"
        param="targetType"
        current={query.targetType ?? ''}
        keep={{ status: keep.status, assignee: query.assignee }}
        options={TARGET_TABS}
      />
      <FilterChips
        label="Durum"
        basePath="/yonetim/raporlar"
        param="status"
        current={query.status === 'ACTIVE' ? '' : query.status}
        keep={{ targetType: query.targetType, assignee: query.assignee }}
        options={[
          { value: '', label: 'Aktif' },
          ...(['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const).map((value) => ({
            value,
            label: REPORT_STATUS_LABEL[value],
          })),
        ]}
      />
      <FilterChips
        label="Atama"
        basePath="/yonetim/raporlar"
        param="assignee"
        current={query.assignee ?? ''}
        keep={{ status: keep.status, targetType: query.targetType }}
        options={[
          { value: '', label: 'Herkes' },
          { value: 'me', label: 'Bana atanan' },
          { value: 'unassigned', label: 'Atanmamış' },
        ]}
      />
      {!page ? (
        <EmptyState
          title="Filtre geçersiz"
          description="Adres çubuğundaki filtre tanınmadı. Filtreleri sıfırlayıp tekrar dene."
        />
      ) : page.items.length === 0 ? (
        <EmptyState
          title="Bu filtrede rapor yok"
          description="Yeni raporlar geldiğinde burada görünür."
        />
      ) : (
        <div className="adm-cards">
          {page.items.map((report) => (
            <ReportCard key={report.id} report={report} meId={actor.userId} />
          ))}
        </div>
      )}
      {page && <Pager basePath="/yonetim/raporlar" params={keep} nextCursor={page.nextCursor} />}
    </>
  );
}
