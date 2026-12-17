import { AsyncState, Card, PageContainer } from '@/components/ui';

export default function ProfileMyOffersLoading() {
  return (
    <PageContainer className="py-7 md:py-10">
      <AsyncState status="loading" title="Taleplerin yükleniyor…">
        <div aria-hidden="true" className="grid gap-4">
          {[1, 2, 3].map((row) => (
            <Card key={row} className="grid gap-3">
              <div className="campus-skeleton h-5 w-1/3" />
              <div className="campus-skeleton h-6 w-2/3" />
              <div className="campus-skeleton h-10 w-1/2" />
            </Card>
          ))}
        </div>
      </AsyncState>
    </PageContainer>
  );
}
