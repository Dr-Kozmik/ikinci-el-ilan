import type { Metadata } from "next";
import { BookOpen, Compass, FileText, FolderOpen, HeartHandshake, Info, Wrench } from "lucide-react";
import { ButtonLink, Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Hakkımızda",
  description:
    "Kampüs360, Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları için bağımsız akademik dayanışma ve karşılıksız materyal paylaşım platformudur.",
};

const SHARED_MATERIALS = [
  {
    icon: BookOpen,
    title: "Ders kitapları",
    description: "Dönemi biten temel mühendislik ve bölüm kitaplarını yeni öğrencilere ulaştır.",
  },
  {
    icon: FileText,
    title: "Ders notları",
    description: "Özenle tutulmuş defterleri, özetleri ve çıkmış çalışma kağıtlarını paylaş.",
  },
  {
    icon: Wrench,
    title: "Araç gereçler",
    description: "Hesap makinesi, T cetveli, pergel ve çizim ekipmanları rafta beklemesin.",
  },
  {
    icon: FolderOpen,
    title: "Dijital kaynaklar",
    description: "Paylaşım hakkına sahip olduğun PDF, sunum ve çalışma belgelerini güvenle aktar.",
  },
  {
    icon: Compass,
    title: "Diğer akademik materyaller",
    description: "Laboratuvar önlükleri, proje bileşenleri ve eğitim sürecini kolaylaştıran diğer araçlar.",
  },
] as const;

export default function AboutPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <span className="inline-flex items-center rounded-[var(--radius-control)] bg-support-soft px-3 py-1 text-xs font-bold tracking-wide text-support-ink">
            Akademik Dayanışma
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Hakkımızda</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Kampüs360, Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları için geliştirilmiş bağımsız
            bir akademik dayanışma ve materyal paylaşım platformudur.
          </p>
        </header>

        <section
          aria-label="Kampüs360 sloganı"
          className="rounded-[var(--radius-hero)] bg-navy p-6 text-canvas sm:p-8"
        >
          <p className="text-xs font-bold uppercase tracking-widest text-support">Kampüs360 yaklaşımı</p>
          <p className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
            &ldquo;Sende durmasın, geleceğe ulaşsın.&rdquo;
          </p>
          <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-[var(--on-dark-muted)] sm:text-base">
            Her dönem sonunda dolaplarda bekleyen ders kitapları, notlar, mühendislik araç gereçleri ve dijital
            kaynaklar bir başka öğrencinin eğitim yolculuğuna doğrudan katkı sunabilir. Kampüs360, bu paylaşımı
            tamamen karşılıksız dayanışma temelinde düzenler.
          </p>
        </section>

        <section aria-labelledby="about-materials-heading" className="space-y-4">
          <div className="space-y-1">
            <h2 id="about-materials-heading" className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
              Neler paylaşılır?
            </h2>
            <p className="text-sm text-muted sm:text-base">
              Platformda yalnızca akademik süreci destekleyen materyaller karşılıksız olarak paylaşılır.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {SHARED_MATERIALS.map(({ icon: Icon, title, description }) => (
              <Card key={title} className="flex items-start gap-4">
                <div
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-navy">{title}</h3>
                  <p className="text-sm leading-relaxed text-muted">{description}</p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <Card tone="surface" className="space-y-3">
          <div className="flex items-center gap-3">
            <div
              className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
              aria-hidden="true"
            >
              <HeartHandshake className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-extrabold text-navy">Karşılıksız dayanışma ve güvenli topluluk</h2>
          </div>
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Kampüs360 ticari bir mecra değildir. Tüm ilanlar ve forum konuları moderatör onayından geçer, iletişim
            uygulama içi mesajlaşma üzerinden yürütülür ve kullanıcıların kişisel e-posta adresleri kamuya açık
            gösterilmez.
          </p>
        </Card>

        <Card className="flex items-start gap-3 border-border bg-canvas">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-bold text-navy">Bağımsız öğrenci platformu bildirimi</h2>
            <p className="text-sm leading-relaxed text-muted">
              Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi&apos;nin resmî hizmeti değildir.
            </p>
          </div>
        </Card>

        <div className="flex flex-wrap gap-3 pt-2">
          <ButtonLink href="/kesfet" variant="primary">
            İlanları keşfet
          </ButtonLink>
          <ButtonLink href="/nasil-calisir" variant="secondary">
            Nasıl çalışır?
          </ButtonLink>
        </div>
      </div>
    </PageContainer>
  );
}
