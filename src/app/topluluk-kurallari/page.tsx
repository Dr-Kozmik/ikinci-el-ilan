import type { Metadata } from "next";
import { BookCheck, Copyright, Gavel, HeartHandshake, MapPin, MessageCircleWarning } from "lucide-react";
import { ButtonLink, Card, PageContainer } from "@/features/ui";

export const metadata: Metadata = {
  robots: { index: true, follow: true },
  title: "Topluluk Kuralları",
  description:
    "Kampüs360 topluluk kuralları: karşılıksız akademik paylaşım, saygılı iletişim, telif hakkı sorumluluğu, kampüste güvenli buluşma ve moderasyon ilkeleri.",
};

const RULES = [
  {
    icon: HeartHandshake,
    title: "1. Karşılıksız akademik paylaşım",
    points: [
      "Kampüs360 yalnızca Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları arasında karşılıksız akademik dayanışma için kullanılır.",
      "Platformda satış, ticari kazanç, ücret talebi ve takas yasaktır.",
      "Akademik materyal kapsamı dışındaki ticari duyurular, reklamlar veya tanıtımlar onaylanmaz.",
    ],
  },
  {
    icon: MessageCircleWarning,
    title: "2. Uygunsuz içerik ve saygılı iletişim",
    points: [
      "İlanlarda, mesajlaşmalarda ve forum konularında saygılı, açık ve yapıcı bir dil kullanılması zorunludur.",
      "Hakaret, tehdit, ayrımcılık, spam, yanıltıcı bilgi veya başka kullanıcıları rahatsız eden davranışlara izin verilmez.",
      "İlan paylaşmak için forum yerine “İlan paylaş” akışı kullanılmalıdır.",
    ],
  },
  {
    icon: Copyright,
    title: "3. Telif hakkı ve dijital dosya sorumluluğu",
    points: [
      "Dijital kaynak kategorisinde yalnızca paylaşma hakkına sahip olduğun notları, çalışma belgelerini ve izinli dokümanları yükleyebilirsin.",
      "Telif hakkı ihlali içeren, izinsiz çoğaltılmış, zararlı yazılım barındıran veya makro içeren dosyalar yasaktır.",
      "Yükleme sırasında verilen telif ve paylaşım hakkı onayının doğruluğundan içeriği paylaşan üye sorumludur.",
    ],
  },
  {
    icon: MapPin,
    title: "4. Kampüste güvenli buluşma ve kişisel veri gizliliği",
    points: [
      "Fiziksel materyal teslimleri için merkez kütüphane, fakülte girişi veya öğrenci kantini gibi kalabalık ve kamusal kampüs alanlarını tercih et.",
      "İlan açıklamalarında, forum mesajlarında veya sohbetlerde telefon numarası, e-posta adresi, ev adresi gibi kişisel iletişim bilgilerini paylaşma.",
      "Teslim sırasında iki taraflı teslim onayını kullanarak sürecin net biçimde tamamlanmasını sağla.",
    ],
  },
  {
    icon: Gavel,
    title: "5. Moderasyon, bildirim ve yaptırımlar",
    points: [
      "Tüm yeni ilanlar, önemli ilan düzenlemeleri ve forum konuları moderatör onayından sonra yayına alınır.",
      "Kurallara aykırı bir içerik veya davranış gördüğünde uygulama içindeki “Bildir” eylemiyle moderasyon ekibine iletebilirsin.",
      "Kural ihlallerinde içerik reddedilebilir veya yayından kaldırılabilir; tekrarlayan ya da ağır ihlallerde uyarı, geçici kısıtlama veya hesap askıya alma yaptırımları uygulanır.",
    ],
  },
] as const;

export default function CommunityRulesPage() {
  return (
    <PageContainer size="content" className="py-8 sm:py-12">
      <div className="space-y-8">
        <header className="space-y-4">
          <span className="inline-flex items-center rounded-[var(--radius-control)] bg-support-soft px-3 py-1 text-xs font-bold tracking-wide text-support-ink">
            Güvenli Topluluk
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">Topluluk Kuralları</h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted sm:text-lg">
            Kampüs360&apos;ın güvenilir, düzenli ve karşılıksız dayanışma odaklı kalması için her üyenin aşağıdaki
            temel ilkelere uyması beklenir.
          </p>
        </header>

        <div className="space-y-4">
          {RULES.map(({ icon: Icon, title, points }) => (
            <Card key={title} className="space-y-3">
              <div className="flex items-center gap-3">
                <div
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-navy-soft text-navy"
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-lg font-extrabold text-navy">{title}</h2>
              </div>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink sm:text-base">
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <Card tone="surface" className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <BookCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-muted">
              Hukuki çerçeve ve veri işleme detayları için Kullanım Koşulları ve Gizlilik Politikası sayfalarını da
              inceleyebilirsin.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/kullanim-kosullari" variant="secondary" size="sm">
              Kullanım koşulları
            </ButtonLink>
            <ButtonLink href="/gizlilik" variant="ghost" size="sm">
              Gizlilik politikası
            </ButtonLink>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
