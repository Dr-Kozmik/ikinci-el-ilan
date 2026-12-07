import { AsyncState, PageContainer } from "./ui";

type RouteLoadingProps = {
  title: string;
  /** `grid`: listing cards, `list`: rows (messages, notifications), `detail`: one large block with a side column. */
  variant?: "grid" | "list" | "detail";
};

/** Route-level skeleton shared by loading.tsx files (DESIGN.md: every screen has a skeleton state). */
export function RouteLoading({ title, variant = "grid" }: RouteLoadingProps) {
  return (
    <PageContainer className="campus-route-skeleton">
      <AsyncState status="loading" title={title}>
        <div aria-hidden="true" className="campus-route-skeleton__body">
          <div className="campus-skeleton campus-route-skeleton__title" />
          <div className="campus-skeleton campus-route-skeleton__lead" />
          {variant === "grid" && (
            <div className="campus-listing-grid">
              {[1, 2, 3, 4].map((item) => (
                <div className="campus-route-skeleton__card" key={item}>
                  <div className="campus-skeleton campus-route-skeleton__image" />
                  <div className="campus-skeleton campus-route-skeleton__line" />
                  <div className="campus-skeleton campus-route-skeleton__line campus-route-skeleton__line--short" />
                </div>
              ))}
            </div>
          )}
          {variant === "list" && (
            <div className="campus-route-skeleton__rows">
              {[1, 2, 3, 4, 5].map((item) => (
                <div className="campus-skeleton campus-route-skeleton__row" key={item} />
              ))}
            </div>
          )}
          {variant === "detail" && (
            <div className="campus-route-skeleton__detail">
              <div className="campus-skeleton campus-route-skeleton__image" />
              <div>
                <div className="campus-skeleton campus-route-skeleton__line" />
                <div className="campus-skeleton campus-route-skeleton__line campus-route-skeleton__line--short" />
                <div className="campus-skeleton campus-route-skeleton__row" />
              </div>
            </div>
          )}
        </div>
      </AsyncState>
    </PageContainer>
  );
}
