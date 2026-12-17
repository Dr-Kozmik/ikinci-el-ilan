import {
  ArrowRight,
  BookOpen,
  FilePlus2,
  FileText,
  HeartHandshake,
  MessageSquare,
  NotebookText,
  Package,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ListingCardDTO } from '@/components/listing-card';
import { ButtonLink, PageContainer } from '@/components/ui';
import { CATEGORY_DEFINITIONS, type ListingCategoryValue } from '@/features/listings/categories';
import { HeroSlider } from './hero-slider';
import { LatestListings } from './latest-listings';

export type PublicLandingProps = {
  /** Real approved campus listings fetched on the server (max 8, ADR-012 / ADR-017). */
  listings?: readonly ListingCardDTO[];
  /** Controls whether interactive member-only favorite buttons are enabled. */
  viewerKind?: 'member' | 'guest';
};

const CATEGORY_METADATA: Record<ListingCategoryValue, { icon: ReactNode; subtitle: string }> = {
  BOOK: {
    icon: <BookOpen size={20} aria-hidden="true" />,
    subtitle: 'Ders kitapları ve kaynak yayınlar',
  },
  NOTES: {
    icon: <NotebookText size={20} aria-hidden="true" />,
    subtitle: 'Özetler, çalışma ve laboratuvar notları',
  },
  EQUIPMENT: {
    icon: <Wrench size={20} aria-hidden="true" />,
    subtitle: 'Hesap makinesi, çizim ve lab gereçleri',
  },
  DIGITAL: {
    icon: <FileText size={20} aria-hidden="true" />,
    subtitle: 'PDF, sunum, tablo ve paylaşıma uygun dosyalar',
  },
  OTHER: {
    icon: <Package size={20} aria-hidden="true" />,
    subtitle: 'Diğer tüm kampüs ve ders materyalleri',
  },
};

/** Poster colour coding: PAYLAŞ (give) = orange, FAYDALAN (receive) = turquoise, everything else = navy. */
const STEP_ICON_TONES = {
  give: 'bg-[var(--accent)] text-[var(--navy)]',
  receive: 'bg-[var(--support)] text-[var(--navy)]',
  brand: 'bg-[var(--navy)] text-[var(--canvas)]',
} as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: '1. Adım',
    title: 'Materyalini paylaş',
    tone: 'give',
    description: 'Kitap, ders notu, araç gereç veya dijital kaynağını ekle ve onaya gönder.',
    icon: <FilePlus2 size={20} aria-hidden="true" />,
  },
  {
    step: '2. Adım',
    title: 'İlanın yönetici tarafından incelenir',
    tone: 'brand',
    description:
      'Paylaşmak anında yayın değil, onaya göndermektir; moderatör ekibi içeriği kontrol eder.',
    icon: <ShieldCheck size={20} aria-hidden="true" />,
  },
  {
    step: '3. Adım',
    title: 'Onaylanınca öğrencilerle iletişime geç',
    tone: 'receive',
    description:
      'Onaylanan ilanlar yayına girer; fiziksel materyallerde kampüste buluş, dijital kaynaklara doğrudan ulaş.',
    icon: <MessageSquare size={20} aria-hidden="true" />,
  },
  {
    step: '4. Adım',
    title: 'Dayanışmaya katkıda bulun',
    tone: 'brand',
    description:
      'İhtiyacın bittiğinde materyalini yeni bir öğrenciye aktararak akademik dayanışmayı büyüt.',
    icon: <HeartHandshake size={20} aria-hidden="true" />,
  },
] as const;

export function PublicLanding({ listings = [], viewerKind = 'guest' }: PublicLandingProps) {
  const latestListings = listings.slice(0, 8);

  return (
    <PageContainer className="campus-landing">
      <HeroSlider />

      <section aria-labelledby="campus-categories-title" className="campus-landing-section">
        <div className="campus-landing-section__header">
          <div>
            <h2 id="campus-categories-title">Kategoriler</h2>
            <p>İhtiyacın olan akademik materyali kategoriye göre hızlıca bul.</p>
          </div>
        </div>

        <nav aria-label="Akademik kategoriler">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
            {CATEGORY_DEFINITIONS.map((category, index) => {
              const meta = CATEGORY_METADATA[category.value];
              const isLastOddMobile = index === CATEGORY_DEFINITIONS.length - 1;
              return (
                <li
                  key={category.value}
                  className={isLastOddMobile ? 'col-span-2 min-w-0 sm:col-span-1' : 'min-w-0'}
                >
                  <Link
                    href={`/kesfet?kategori=${category.slug}`}
                    className="group flex h-full min-h-[44px] flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-4 transition-colors hover:border-[var(--navy)] hover:bg-[var(--navy-soft)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--navy)] text-[var(--support)]">
                        {meta.icon}
                      </span>
                      <ArrowRight
                        size={17}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--navy)]"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="block break-words text-sm font-extrabold tracking-tight text-[var(--navy)]">
                        {category.label}
                      </span>
                      <span className="mt-1 block break-words text-xs leading-snug text-[var(--muted)]">
                        {meta.subtitle}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </section>

      <section aria-labelledby="campus-latest-title" className="campus-landing-section">
        <div className="campus-landing-section__header">
          <div>
            <h2 id="campus-latest-title">Son ilanlar</h2>
            <p>Yönetici onayından geçip yayına giren en güncel paylaşımlar.</p>
          </div>
          <ButtonLink href="/kesfet" variant="secondary">
            Tüm ilanları keşfet
            <ArrowRight size={17} aria-hidden="true" />
          </ButtonLink>
        </div>

        <LatestListings initialListings={latestListings} viewerKind={viewerKind} />
      </section>

      <section aria-labelledby="campus-how-it-works-title" className="campus-landing-section">
        <div className="campus-landing-section__header">
          <div>
            <h2 id="campus-how-it-works-title">Nasıl çalışır?</h2>
            <p>
              Paylaşmak anında yayın değil, onaya göndermektir. Her ilan topluluk güvenliği için
              yayına girmeden önce incelenir.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <li
              key={item.step}
              className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] ${STEP_ICON_TONES[item.tone]}`}
                >
                  {item.icon}
                </span>
                <span className="rounded-full bg-[var(--navy-soft)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--navy)]">
                  {item.step}
                </span>
              </div>
              <h3 className="mt-3 break-words text-base font-extrabold tracking-tight text-[var(--navy)]">
                {item.title}
              </h3>
              <p className="mt-1.5 break-words text-sm text-[var(--muted)]">{item.description}</p>
            </li>
          ))}
        </ol>
      </section>
    </PageContainer>
  );
}
