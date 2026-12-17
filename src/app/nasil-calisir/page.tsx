import type { Metadata } from "next";
import { CheckCircle2, ClipboardCheck, HeartHandshake, MessageSquare, Share2 } from "lucide-react";
import { ButtonLink, Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Nasıl çalışır?",
  description:
    "Kampüs360 üzerinde materyal paylaşma, yönetici onay süreci, güvenli iletişim, dijital indirme ve karşılıksız teslim adımları.",
};

const STEPS = [
  {
    number: "01",
    icon: Share2,
    title: "Materyalini paylaş (onaya gönder)",
    summary:
      "Kampüs e-postanla giriş yap, kategoriyi ve ilgili ders bilgilerini seçerek ilanını oluştur. Fiziksel materyallerde fotoğraf ve kullanım durumunu; dijital kaynaklarda ise desteklenen dosyaları ve telif hakkı onayını ekleyerek ilanını onaya gönder.",
    note: "Paylaşmak anında yayın değildir; her yeni ilan önce moderasyon kuyruğuna alınır.",
  },
  {
    number: "02",
    icon: ClipboardCheck,
    title: "Yönetici incelemesi",
    summary:
      "Moderatör ekibi ilanının akademik paylaşım kurallarına, kategori doğruluğuna ve güvenlik ölçütlerine uygunluğunu kontrol eder. Eksik ya da uygunsuz bir nokta varsa red gerekçesi açıkça sana bildirilir; ilanını düzenleyip yeniden onaya gönderebilirsin.",
    note: "Yayındaki ilanlarda yapılan önemli değişiklikler de mevcut sürüm korunarak onaya sunulur.",
  },
  {
    number: "03",
    icon: MessageSquare,
    title: "Onaylanınca iletişim ve erişim",
    summary:
      "İlanın onaylandığında diğer kampüs üyeleri materyaline ulaşabilir. Fiziksel materyallerde ilgilenen öğrenciler “Talip ol” adımıyla talep iletir, uygulama içi mesajlaşma üzerinden kampüste buluşma planlanır ve iki taraflı teslim onayı ile süreç tamamlanır.",
    note: "Dijital kaynaklarda fiziksel teslim adımı bulunmaz; giriş yapmış kampüs üyeleri dosyaları doğrudan ve güvenli biçimde indirebilir.",
  },
  {
    number: "04",
    icon: HeartHandshake,
    title: "Dayanışmaya katkıda bulun",
    summary:
      "Kullanmadığın kitap, not, araç gereç veya dijital çalışma kaynaklarını yeni dönemdeki arkadaşlarına aktararak kampüs içi akademik dayanışmayı büyüt. Ders soruları ve proje deneyimleri için forum bölümünü de kullanabilirsin.",
    note: "Her paylaşım karşılıksızdır ve Mühendislik Fakültesi topluluğunun ortak birikimini güçlendirir.",
  },
] as const;

export default function HowItWorksPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <span className="inline-flex items-center rounded-[var(--radius-control)] bg-navy-soft px-3 py-1 text-xs font-bold tracking-wide text-navy">
            Adım Adım Rehber
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Kampüs360 nasıl çalışır?</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Kampüs360&apos;ta tüm paylaşımlar şeffaf bir onay ve güvenli teslim akışıyla yürütülür. Paylaşmak anında
            yayın değil, yönetici onayına göndermektir.
          </p>
        </header>

        <Card tone="surface" className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-support-ink" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            <strong className="font-bold text-navy">Önemli hatırlatma:</strong> Her yeni ilan ve forum konusu moderatör
            onayından sonra yayına girer. Böylece kampüs içi paylaşımların düzenli, güvenilir ve akademik odaklı
            kalması sağlanır.
          </p>
        </Card>

        <ol className="grid gap-4">
          {STEPS.map(({ number, icon: Icon, title, summary, note }) => (
            <li key={number}>
              <Card className="space-y-3">
                <div className="flex items-start gap-4">
                  <div className="flex flex-col items-center gap-1">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-navy text-sm font-extrabold text-canvas">
                      {number}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-navy" aria-hidden="true" />
                      <h2 className="text-lg font-extrabold text-navy">{title}</h2>
                    </div>
                    <p className="text-sm leading-relaxed text-ink sm:text-base">{summary}</p>
                    <p className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-xs leading-relaxed text-muted sm:text-sm">
                      {note}
                    </p>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>

        <Card className="flex flex-col items-start justify-between gap-4 bg-navy text-canvas sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold">Paylaşmaya ya da keşfetmeye hazır mısın?</h2>
            <p className="text-sm text-[var(--on-dark-muted)]">
              Onaylı ilanları hemen inceleyebilir veya elindeki materyali onaya gönderebilirsin.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/ilan/yeni" variant="primary">
              İlan paylaş
            </ButtonLink>
            <ButtonLink href="/kesfet" variant="on-dark">
              İlanları keşfet
            </ButtonLink>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
