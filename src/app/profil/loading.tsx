import { AsyncState, Card, PageContainer } from '@/components/ui';

export default function ProfileLoading() {
  return (
    <PageContainer className="py-7 md:py-10">
      <AsyncState status="loading" title="Profil yükleniyor…">
        <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="grid gap-4">
            <div className="campus-skeleton h-14 w-14 rounded-2xl" />
            <div className="campus-skeleton h-6 w-2/3" />
            <div className="campus-skeleton h-4 w-1/2" />
            <div className="campus-skeleton h-16 w-full" />
          </Card>
          <div className="grid grid-cols-2 gap-4">
            {[1, 2].map((item) => (
              <div key={item} className="campus-route-skeleton__card">
                <div className="campus-skeleton campus-route-skeleton__image" />
                <div className="campus-skeleton campus-route-skeleton__line" />
                <div className="campus-skeleton campus-route-skeleton__line campus-route-skeleton__line--short" />
              </div>
            ))}
          </div>
        </div>
      </AsyncState>
    </PageContainer>
  );
}
