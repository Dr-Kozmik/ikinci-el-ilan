import type { Metadata } from "next";
import { Flag, Info, Mail } from "lucide-react";
import { ButtonLink, Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "İletişim",
  description:
    "Kampüs360 iletişim kanalı: info@kampus360.online e-posta adresi ve uygulama içi bildirim yönlendirmeleri.",
};

export default function ContactPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <span className="inline-flex items-center rounded-[var(--radius-control)] bg-navy-soft px-3 py-1 text-xs font-bold tracking-wide text-navy">
            Destek ve İletişim
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">İletişim</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Öneri, teknik geri bildirim, hesap soruları veya platform işleyişiyle ilgili konular için yalnızca aşağıdaki
            resmî e-posta adresimiz üzerinden bizimle iletişime geçebilirsin.
          </p>
        </header>

        <Card className="space-y-4">
          <div className="flex items-start gap-4">
            <div
              className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
              aria-hidden="true"
            >
              <Mail className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-2">
              <h2 className="text-lg font-extrabold text-navy">E-posta ile ulaşın</h2>
              <p className="text-sm leading-relaxed text-muted sm:text-base">
                Mesajında konuyu kısaca özetlemen ve varsa ilgili sayfa bağlantısını eklemen inceleme sürecini
                hızlandırır.
              </p>
              <div className="pt-1">
                <a
                  href="mailto:info@kampus360.online"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-4 py-2 text-base font-bold text-navy underline-offset-4 hover:bg-navy-soft hover:underline break-all"
                >
                  info@kampus360.online
                </a>
              </div>
            </div>
          </div>
        </Card>

        <Card tone="surface" className="space-y-3">
          <div className="flex items-start gap-4">
            <div
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-control)] bg-support-soft text-support-ink"
              aria-hidden="true"
            >
              <Flag className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-2">
              <h2 className="text-lg font-extrabold text-navy">Uygunsuz içerikler için “Bildir” eylemini kullanın</h2>
              <p className="text-sm leading-relaxed text-ink sm:text-base">
                Topluluk kurallarına aykırı bir ilan, mesaj veya forum paylaşımı gördüğünde e-posta göndermek yerine
                doğrudan ilgili içerikteki <strong className="font-bold text-navy">“Bildir”</strong> eylemini
                kullanmanı öneririz. Uygulama içi bildirimler doğrudan moderasyon kuyruğuna düşer ve çok daha hızlı
                incelenir.
              </p>
            </div>
          </div>
        </Card>

        <Card className="flex items-start gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-bold text-navy">Bağımsız öğrenci platformu</h2>
            <p className="text-sm leading-relaxed text-muted">
              Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi&apos;nin resmî hizmeti değildir.
              Üniversiteye bağlı idari işlemler için fakülte ve öğrenci işleri birimlerinin resmî kanallarını
              kullanmalısın.
            </p>
          </div>
        </Card>

        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/sss" variant="secondary">
            Sıkça sorulan sorular
          </ButtonLink>
          <ButtonLink href="/topluluk-kurallari" variant="ghost">
            Topluluk kuralları
          </ButtonLink>
        </div>
      </div>
    </PageContainer>
  );
}
