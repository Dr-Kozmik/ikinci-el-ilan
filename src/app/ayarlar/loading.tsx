import { AsyncState, Card, PageContainer } from '@/components/ui';

export default function SettingsLoading() {
  return (
    <PageContainer size="content" className="py-7 md:py-10">
      <AsyncState status="loading" title="Ayarlar yükleniyor…">
        <div aria-hidden="true" className="grid gap-6">
          <div className="campus-skeleton h-9 w-48" />
          <Card className="grid gap-4">
            <div className="campus-skeleton h-6 w-40" />
            <div className="campus-skeleton h-11 w-full" />
            <div className="campus-skeleton h-11 w-full" />
            <div className="campus-skeleton h-11 w-44" />
          </Card>
        </div>
      </AsyncState>
    </PageContainer>
  );
}
