"use client";

import { AsyncState, PageContainer } from "../components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <PageContainer size="content" className="campus-route-state">
      <AsyncState status="error" headingLevel={1} onRetry={reset} />
    </PageContainer>
  );
}
