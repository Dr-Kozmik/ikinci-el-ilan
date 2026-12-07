"use client";

import { AsyncState, Button, ButtonLink, PageContainer } from "./ui";

/** Segment-level error.tsx body: retry plus a way out, so a failed section never strands the member. */
export function RouteError({ reset, title }: { reset: () => void; title?: string }) {
  return (
    <PageContainer size="content" className="campus-route-state">
      <AsyncState
        status="error"
        headingLevel={1}
        title={title}
        action={
          <>
            <Button onClick={reset}>Tekrar dene</Button>
            <ButtonLink href="/kesfet" variant="secondary">Keşfet’e dön</ButtonLink>
          </>
        }
      />
    </PageContainer>
  );
}
