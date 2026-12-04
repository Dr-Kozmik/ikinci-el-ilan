import { AsyncState, PageContainer } from "../components/ui";

export default function Loading() {
  return (
    <PageContainer className="campus-route-skeleton">
      <AsyncState status="loading" title="Sayfa yükleniyor…">
        <div aria-hidden="true" className="campus-route-skeleton__body">
          <div className="campus-skeleton campus-route-skeleton__title" />
          <div className="campus-skeleton campus-route-skeleton__lead" />
          <div className="campus-listing-grid">
            {[1, 2, 3, 4].map((item) => (
              <div className="campus-route-skeleton__card" key={item}>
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
