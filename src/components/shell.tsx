import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MobileKeyboardGuard } from "./mobile-keyboard-guard";
import { OfflineBanner } from "./offline-banner";
import { SearchBox, SearchForm } from "./search-box";
import { HeaderNavigation, MobileNavigation, PrimaryNavigation } from "./shell-navigation";
import { SiteFooter } from "./site-footer";
import { PageContainer } from "./ui/page-container";
import { BrandWordmark } from "./brand-wordmark";

export type ShellProps = { children: ReactNode };

export function Shell({ children }: ShellProps) {
  return (
    <div className="campus-shell">
      <MobileKeyboardGuard />
      <a href="#ana-icerik" className="campus-skip-link">Ana içeriğe geç</a>
      <header className="campus-header">
        <PageContainer className="campus-header__body">
          <Link href="/" className="campus-wordmark" aria-label="Kampüs360 ana sayfa">
            <BrandWordmark />
          </Link>
          <PrimaryNavigation />
          <Suspense fallback={<SearchForm />}>
            <SearchBox />
          </Suspense>
          <HeaderNavigation />
        </PageContainer>
      </header>
      <OfflineBanner />
      <main id="ana-icerik" tabIndex={-1} className="campus-main">{children}</main>
      <SiteFooter />
      <MobileNavigation />
    </div>
  );
}
