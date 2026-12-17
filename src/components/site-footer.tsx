import Link from "next/link";
import { PageContainer } from "./ui/page-container";
import { BrandWordmark } from "./brand-wordmark";

export const FOOTER_LINKS = [
  { href: "/hakkimizda", label: "Hakkımızda" },
  { href: "/nasil-calisir", label: "Nasıl çalışır?" },
  { href: "/sss", label: "SSS" },
  { href: "/iletisim", label: "İletişim" },
  { href: "/topluluk-kurallari", label: "Topluluk kuralları" },
  { href: "/gizlilik", label: "Gizlilik politikası" },
  { href: "/kullanim-kosullari", label: "Kullanım koşulları" },
] as const;

export function SiteFooter() {
  return (
    <footer className="campus-site-footer">
      <PageContainer className="campus-site-footer__inner">
        <div className="campus-site-footer__top">
          <div className="campus-site-footer__brand">
            <Link href="/" className="campus-site-footer__wordmark">
              <BrandWordmark />
            </Link>
            <p className="campus-site-footer__slogan">Sende durmasın, geleceğe ulaşsın.</p>
          </div>
          <nav aria-label="Bilgi ve kurallar" className="campus-site-footer__nav">
            <ul>
              {FOOTER_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href}>{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="campus-site-footer__disclaimer">
          Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi&apos;nin resmî hizmeti değildir.
        </p>
      </PageContainer>
    </footer>
  );
}
