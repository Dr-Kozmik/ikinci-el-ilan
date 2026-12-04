import { AsyncState, Card, PageContainer } from '@/components/ui';

export default function MyListingsLoading() {
  return (
    <PageContainer className="py-7 md:py-10">
      <AsyncState status="loading" title="İlanlarım yükleniyor…">
        <div aria-hidden="true" className="grid gap-4">
          <div className="campus-skeleton h-9 w-52" />
          {[1, 2, 3].map((row) => (
            <Card key={row} className="grid gap-4 sm:grid-cols-[176px_minmax(0,1fr)]">
              <div className="campus-skeleton aspect-[4/3] w-full" />
              <div className="grid content-center gap-3">
                <div className="campus-skeleton h-6 w-2/3" />
                <div className="campus-skeleton h-4 w-1/3" />
                <div className="campus-skeleton h-10 w-1/2" />
              </div>
            </Card>
          ))}
        </div>
      </AsyncState>
    </PageContainer>
  );
}
