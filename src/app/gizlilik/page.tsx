import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Database, Lock, Mail, MessageSquareLock, ShieldCheck, Trash2 } from "lucide-react";
import { Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Gizlilik Politikası",
  description:
    "Kampüs360 veri işleme ilkeleri: kampüs e-postası doğrulaması, maskeli görünen ad, uygulama içi mesajlar, özel S3 depolama, Hostinger SMTP ve hesap silme talebi.",
};

export default function PrivacyPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-[var(--radius-control)] bg-navy-soft px-3 py-1 text-xs font-bold tracking-wide text-navy">
              Veri ve Gizlilik
            </span>
            <span className="text-xs font-semibold text-muted">Son güncelleme: 17 Aralık 2026</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Gizlilik Politikası</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Bu sayfa, Kampüs360 platformunda hangi verilerin neden işlendiğini, nasıl korunduğunu ve verilerin
            üzerindeki haklarını açıklar.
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
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">1. Kampüs e-postası doğrulaması ve oturum güvenliği</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Hesap oluşturma ve doğrulama sürecinde yalnızca <code className="font-semibold text-navy">@ogr.akdeniz.edu.tr</code>{" "}
              uzantılı kampüs e-postası ile tek seferlik doğrulama yapılır. Oturumlar şifreli ve{" "}
              <code className="font-semibold text-navy">HttpOnly</code> çerezler aracılığıyla yönetilir. E-posta
              adresin diğer kullanıcılara açık olarak gösterilmez.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">2. Maskeli görünen ad, avatarlar ve profil fotoğrafı</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Platform genelinde tam adın herkese açık gösterilmez; bunun yerine maskeli görünen ad (örneğin{" "}
              <strong className="font-bold text-navy">M**** O****</strong> biçiminde) kullanılır. Yeni hesaplara
              varsayılan hayvan avatarları atanır. İstersen özel bir profil fotoğrafı yükleyebilirsin; yüklenen özel
              profil fotoğrafları moderasyon onayından geçtikten sonra görünür olur.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <MessageSquareLock className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">3. Uygulama içi mesajlaşmalar</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Uygulama içi sohbet içeriklerine yalnızca ilgili sohbetin tarafları erişebilir. Bir şikâyet veya
              güvenlik bildirimi yapıldığında, moderatör incelemesi yalnızca bildirilen sohbet bağlamıyla sınırlı
              olarak ve denetim kaydı oluşturularak gerçekleştirilir.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <Database className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">4. Özel S3 uyumlu depolama</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              İlan görselleri, dijital kaynak dosyaları ve özel profil fotoğrafları herkese açık olmayan özel S3 uyumlu
              depolama alanında saklanır. Herkese açık depolama kovası kullanılmaz; tüm dosya erişimleri sunucu
              tarafında yetki kontrolünden geçirilerek sunulur.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <Mail className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">5. İşlem e-postaları (Hostinger SMTP)</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Hesap doğrulama ve şifre yenileme gibi temel güvenlik e-postaları Hostinger SMTP altyapısı aracılığıyla
              gönderilir. Kampüs e-posta adresin reklam veya üçüncü taraf tanıtım amaçlarıyla kullanılmaz.
            </p>
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                aria-hidden="true"
              >
                <Trash2 className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-navy">6. Hesap ve veri silme talebi</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink sm:text-base">
              Hesabının ve kişisel verilerinin silinmesi için giriş yaptıktan sonra{" "}
              <Link href="/ayarlar" className="font-bold text-navy underline underline-offset-4">
                Ayarlar
              </Link>{" "}
              sayfasındaki <strong className="font-bold text-navy">“Hesabım ve verilerim”</strong> bölümünden silme
              talebi oluşturabilirsin. Gizlilikle ilgili ek soruların için{" "}
              <a
                href="mailto:info@kampus360.online"
                className="font-bold text-navy underline underline-offset-4 break-all"
              >
                info@kampus360.online
              </a>{" "}
              adresine yazabilirsin.
            </p>
          </Card>
        </div>

        <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted sm:text-sm">
          Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi&apos;nin resmî hizmeti değildir.
        </p>
      </div>
    </PageContainer>
  );
}
