import { University } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { OfflineBanner } from "./offline-banner";
import { SearchBox, SearchForm } from "./search-box";
import { HeaderNavigation, HeaderNavigationLinks, MobileNavigation, MobileNavigationLinks } from "./shell-navigation";
import { PageContainer } from "./ui/page-container";
import { getViewerKind } from "@/lib/campus-page";

export type ShellProps = { children: ReactNode };

/** Server-resolved navigation: members get the full bars, signed-out visitors the public one (ADR-012). */
async function ViewerHeaderNavigation() {
  return <HeaderNavigation guest={(await getViewerKind()) === "guest"} />;
}

async function ViewerMobileNavigation() {
  return <MobileNavigation guest={(await getViewerKind()) === "guest"} />;
}

export function Shell({ children }: ShellProps) {
  return (
    <div className="campus-shell">
      <a href="#ana-icerik" className="campus-skip-link">Ana içeriğe geç</a>
      <header className="campus-header">
        <PageContainer className="campus-header__body">
          <Link href="/" className="campus-wordmark" aria-label="kampüs. ana sayfa">
            kampüs<span>.</span>
          </Link>
          <Link href="/kesfet" className="campus-location">
            <University size={19} aria-hidden="true" />
            <span>Akdeniz Üniversitesi</span>
          </Link>
          <Suspense fallback={<SearchForm />}>
            <SearchBox />
          </Suspense>
          <Suspense fallback={<HeaderNavigationLinks />}>
            <ViewerHeaderNavigation />
          </Suspense>
        </PageContainer>
      </header>
      <OfflineBanner />
      <main id="ana-icerik" tabIndex={-1} className="campus-main">{children}</main>
      <Suspense fallback={<MobileNavigationLinks />}>
        <ViewerMobileNavigation />
      </Suspense>
    </div>
  );
}
