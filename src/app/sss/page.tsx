import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { ButtonLink, Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Sıkça Sorulan Sorular",
  description:
    "İlan onayı, red gerekçeleri, yeniden gönderme, düzenleme onayı, mezun kaydı, dijital kaynak telif kuralları ve kampüste güvenli buluşma hakkında yanıtlar.",
};

const FAQ_ITEMS = [
  {
    id: "ilan-onayi",
    question: "İlan ve forum onayı nasıl işler?",
    answer:
      "Kampüs360’ta her yeni ilan ve forum konusu moderatör onayından sonra yayına girer. İlanı göndermek anında yayın anlamına gelmez; içeriğin önce inceleme kuyruğuna alınır ve topluluk kurallarına uygunluğu doğrulandıktan sonra görünür olur.",
  },
  {
    id: "red-gerekcesi",
    question: "İlanım reddedilirse gerekçesini görebilir miyim?",
    answer:
      "Evet. Moderatörler bir ilanı veya forum konusunu reddettiğinde kararın gerekçesini açıkça yazar. Bu gerekçe ilgili ilan ekranında ve bildirimlerinde doğrudan sana gösterilir.",
  },
  {
    id: "yeniden-gonderme",
    question: "Reddedilen ilanımı veya forum konumu düzenleyip yeniden gönderebilir miyim?",
    answer:
      "Evet. Red gerekçesini inceledikten sonra başlık, açıklama, görsel veya dosya gibi eksik ya da uygunsuz alanları güncelleyip içeriğini tekrar moderatör onayına gönderebilirsin.",
  },
  {
    id: "duzenleme-onayi",
    question: "Yayındaki bir ilanı düzenlersem ilan yayından kalkar mı?",
    answer:
      "Hayır. Onaylı ve yayındaki bir ilanda önemli bir değişiklik yaptığında mevcut onaylı sürüm yayında kalmaya devam eder. Yeni sürüm yönetici onayına gönderilir; onaylandığında ilanın güncel sürümü yayına alınır.",
  },
  {
    id: "mezun-kaydi",
    question: "Mezunlar Kampüs360’a nasıl kayıt olabilir?",
    answer:
      "Şu an yalnızca @ogr.akdeniz.edu.tr uzantılı kampüs e-postası ile kayıt açıktır. Mezunlar için alternatif doğrulama süreci proje sorumlularının değerlendirmesindedir.",
  },
  {
    id: "dijital-kaynaklar",
    question: "Dijital kaynaklarda hangi dosyalar kabul edilir ve telif onayı zorunlu mudur?",
    answer:
      "PDF, DOCX, PPTX, XLSX, TXT ve görsel dosyalar yüklenebilir. Güvenlik gerekçesiyle makro içeren dosyalar (örneğin .docm, .pptm, .xlsm) kabul edilmez. Dijital kaynak yüklerken dosyayı paylaşma hakkına sahip olduğunu ve telif ihlali içermediğini onaylaman zorunludur. Onaylanan dijital dosyaları yalnızca giriş yapmış kampüs üyeleri indirebilir.",
  },
  {
    id: "guvenli-bulusma",
    question: "Fiziksel materyal tesliminde kampüste güvenli buluşma için nelere dikkat etmeliyim?",
    answer:
      "Fiziksel teslimler için merkez kütüphane, fakülte girişi veya öğrenci kantini gibi kalabalık ve kamusal kampüs alanlarını tercih et. Kişisel telefon numaranı ya da e-posta adresini paylaşmadan uygulama içi mesajlaşmayı kullan ve teslim sırasında iki taraflı teslim onayını tamamla.",
  },
] as const;

export default function FaqPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <span className="inline-flex items-center rounded-[var(--radius-control)] bg-navy-soft px-3 py-1 text-xs font-bold tracking-wide text-navy">
            Yardım Merkezi
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Sıkça Sorulan Sorular</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Onay süreci, düzenleme akışı, dijital kaynak kuralları ve kampüste güvenli teslim hakkında en sık sorulan
            konuları aşağıda bulabilirsin.
          </p>
        </header>

        <section aria-label="Sıkça sorulan sorular listesi" className="space-y-3">
          {FAQ_ITEMS.map((item, index) => (
            <details
              key={item.id}
              open={index === 0}
              className="group rounded-[var(--radius-card)] border border-border bg-canvas"
            >
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-left text-base font-bold text-navy [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">{item.question}</span>
                <ChevronDown
                  className="h-5 w-5 shrink-0 text-navy transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border px-5 py-4 text-sm leading-relaxed text-ink sm:text-base">
                {item.answer}
              </div>
            </details>
          ))}
        </section>

        <Card tone="surface" className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-navy">Aradığın yanıtı bulamadın mı?</h2>
            <p className="text-sm text-muted">
              Topluluk kurallarını inceleyebilir veya e-posta üzerinden doğrudan bizimle iletişime geçebilirsin.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/iletisim" variant="secondary">
              İletişime geç
            </ButtonLink>
            <ButtonLink href="/topluluk-kurallari" variant="ghost">
              Topluluk kuralları
            </ButtonLink>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
