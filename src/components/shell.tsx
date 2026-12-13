import { University } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { OfflineBanner } from "./offline-banner";
import { SearchBox, SearchForm } from "./search-box";
import { HeaderNavigation, MobileNavigation } from "./shell-navigation";
import { PageContainer } from "./ui/page-container";

export type ShellProps = { children: ReactNode };

export function Shell({ children }: ShellProps) {
  return (
    <div className="campus-shell">
      <a href="#ana-icerik" className="campus-skip-link">Ana içeriğe geç</a>
      <header className="campus-header">
        <PageContainer className="campus-header__body">
          <Link href="/" className="campus-wordmark" aria-label="Kampüs360 ana sayfa">
            Kampüs<span>360</span>
          </Link>
          <Link href="/kesfet" className="campus-location">
            <University size={19} aria-hidden="true" />
            <span>Akdeniz Üniversitesi</span>
          </Link>
          <Suspense fallback={<SearchForm />}>
            <SearchBox />
          </Suspense>
          <HeaderNavigation />
        </PageContainer>
      </header>
      <OfflineBanner />
      <main id="ana-icerik" tabIndex={-1} className="campus-main">{children}</main>
      <MobileNavigation />
    </div>
  );
}
