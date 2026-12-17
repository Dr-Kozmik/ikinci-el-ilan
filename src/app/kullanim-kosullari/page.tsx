import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Ban, FileCheck2, Scale, ShieldAlert } from "lucide-react";
import { Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Kullanım Koşulları",
  description:
    "Kampüs360 kullanım koşulları: bağımsız öğrenci platformu statüsü, ticari işlem yasağı, kullanıcı ve telif sorumluluğu ile zorunlu moderasyon ilkeleri.",
};

export default function TermsPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-[var(--radius-control)] bg-navy-soft px-3 py-1 text-xs font-bold tracking-wide text-navy">
              Hukuki Çerçeve
            </span>
            <span className="text-xs font-semibold text-muted">Son güncelleme: 17 Aralık 2026</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Kullanım Koşulları</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Kampüs360&apos;a kayıt olarak veya platformu kullanarak aşağıdaki temel koşulları kabul etmiş sayılırsın.
          </p>
        </header>

        <Card tone="surface" className="flex items-start gap-3 border-border">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <p className="text-sm font-medium leading-relaxed text-ink">
            Not: Bu metin proje sorumlularının hukuki onayına sunulmak üzere hazırlanmış taslaktır.
          </p>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <Scale className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">1. Bağımsız öğrenci platformu</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Kampüs360, Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları arasında akademik
              dayanışmayı desteklemek amacıyla oluşturulmuş bağımsız bir öğrenci platformudur. Akdeniz
              Üniversitesi&apos;nin resmî hizmeti değildir ve üniversite yönetimiyle resmî bir kurumsal bağ taşımaz.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <Ban className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">2. Ticari işlem ve aracılık yapılmaz</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Platformda satış, ödeme, kargo, komisyon veya ticari aracılık yapılmaz; ücretli ilan ve takas
              desteklenmez. Kampüs360 yalnızca karşılıksız akademik materyal paylaşımı için listeleme ve uygulama içi
              iletişim ortamı sağlar.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <FileCheck2 className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">3. Kullanıcı sorumluluğu ve telif uyumu</h2>
            </div>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink sm:text-base">
              <li>
                Kullanıcılar, oluşturdukları ilan ve forum içeriklerinin doğruluğundan ve güncelliğinden kendileri
                sorumludur.
              </li>
              <li>
                Dijital kaynak yükleyen kullanıcılar, ilgili dosyayı paylaşma hakkına sahip olduklarını ve telif hakkı
                ihlali oluşturmadığını beyan eder.
              </li>
              <li>
                Fiziksel materyallerin elden teslimi tarafların kendi sorumluluğundadır; buluşmaların kampüs içindeki
                kalabalık ve kamusal alanlarda yapılması önerilir.
              </li>
            </ul>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">4. Zorunlu moderasyon, kaldırma ve yaptırımlar</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Tüm yeni ilanlar, yayındaki ilanlarda yapılan önemli düzenlemeler ve forum konuları moderatör onayına
              tabidir. Platform yönetimi,{" "}
              <Link href="/topluluk-kurallari" className="font-bold text-navy underline underline-offset-4">
                Topluluk Kuralları
              </Link>{" "}
              veya yürürlükteki mevzuata aykırı içerikleri reddetme ya da yayından kaldırma, ayrıca kural ihlali
              halinde kullanıcıya uyarı verme veya hesabı askıya alma hakkını saklı tutar.
            </p>
          </Card>
        </div>

        <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted sm:text-sm">
          Koşullara ilişkin soruların için{" "}
          <a href="mailto:info@kampus360.online" className="font-bold text-navy underline underline-offset-4 break-all">
            info@kampus360.online
          </a>{" "}
          adresinden iletişime geçebilirsin.
        </p>
      </div>
    </PageContainer>
  );
}
