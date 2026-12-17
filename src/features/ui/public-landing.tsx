import { ArrowRight, BookOpen, CheckCircle2, FilePlus2, GraduationCap, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ListingGrid, ListingPreviewCard, type ListingCardDTO } from "../../components/listing-card";
import { ButtonLink, PageContainer } from "../../components/ui";

export type PublicLandingProps = {
  /** Illustrative sample cards for the landing page; the real campus listings live on /kesfet (guest-readable, ADR-012). */
  listings?: readonly ListingCardDTO[];
  /** Optional approved public photo. The hero uses a CSS illustration when omitted. */
  heroImageUrl?: string;
};

function HeroArt({ imageUrl }: { imageUrl?: string }) {
  return (
    <div className="campus-hero__art" aria-hidden="true">
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="campus-hero__image" src={imageUrl} alt="" fetchPriority="high" decoding="async" />
      ) : (
        <div className="campus-hero__books">
          <div className="campus-hero__orbit" />
          <div className="campus-hero__book campus-hero__book--back" />
          <div className="campus-hero__book campus-hero__book--front">
            <BookOpen size={38} strokeWidth={1.4} />
            <span />
            <span />
          </div>
        </div>
      )}
    </div>
  );
}

export function PublicLanding({ listings = [], heroImageUrl }: PublicLandingProps) {
  const samples = listings.slice(0, 4);

  return (
    <PageContainer className="campus-landing">
      <section className="campus-hero" aria-labelledby="campus-hero-title">
        <div className="campus-hero__copy">
          <p className="campus-hero__eyebrow"><span /> Kampüs içi kitap paylaşımı</p>
          <h1 id="campus-hero-title">Kampüsünde keşfet,<br /> <em>anlaş, buluş.</em></h1>
          <p className="campus-hero__description">
            Ders kitabını karşılıksız ver ya da takas et. İhtiyacın olan kitaba talip ol, kampüste buluş.
          </p>
          <div className="campus-hero__actions">
            <ButtonLink href="/kesfet">
              İlanları keşfet <ArrowRight size={18} aria-hidden="true" />
            </ButtonLink>
            <ButtonLink href="/ilan/yeni" variant="on-dark">
              <Plus size={18} aria-hidden="true" /> İlan ver
            </ButtonLink>
          </div>
        </div>
        <HeroArt imageUrl={heroImageUrl} />
      </section>

      <nav className="campus-landing-shortcuts" aria-label="Başlangıç bağlantıları">
        <Link href="/kesfet" className="campus-landing-shortcut">
          <span className="campus-landing-shortcut__icon"><BookOpen size={23} aria-hidden="true" /></span>
          <span>
            <strong>Ders kitapları</strong>
            <small>Kitap adına veya derse göre ara</small>
          </span>
          <ArrowRight size={17} className="campus-landing-shortcut__arrow" aria-hidden="true" />
        </Link>
        <Link href="/giris" className="campus-landing-shortcut">
          <span className="campus-landing-shortcut__icon"><GraduationCap size={23} aria-hidden="true" /></span>
          <span>
            <strong>Öğrenci e-postasıyla giriş</strong>
            <small>Talip ol, mesajlaş, ilan paylaş</small>
          </span>
          <ArrowRight size={17} className="campus-landing-shortcut__arrow" aria-hidden="true" />
        </Link>
      </nav>

      <section aria-labelledby="campus-how-it-works-title" className="campus-landing-section">
        <div className="campus-landing-section__header">
          <div>
            <h2 id="campus-how-it-works-title">Nasıl çalışır?</h2>
            <p>Her ilan kampüs topluluğu için yayınlanmadan önce gözden geçirilir.</p>
          </div>
        </div>
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
          <li className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--canvas)] text-[var(--forest)]">
                <FilePlus2 size={20} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-[var(--forest-light)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--forest)]">
                1. Adım
              </span>
            </div>
            <h3 className="mt-3 text-base font-extrabold tracking-tight text-[var(--ink)]">
              İlanını oluştur
            </h3>
            <p className="mt-1.5 text-sm text-[var(--muted)] break-words">
              Kitabının fotoğrafını ekle, karşılıksız ya da takas olarak onaya gönder.
            </p>
          </li>
          <li className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--canvas)] text-[var(--forest)]">
                <ShieldCheck size={20} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-[var(--forest-light)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--forest)]">
                2. Adım
              </span>
            </div>
            <h3 className="mt-3 text-base font-extrabold tracking-tight text-[var(--ink)]">
              İlanın yönetici tarafından incelenir
            </h3>
            <p className="mt-1.5 text-sm text-[var(--muted)] break-words">
              Güvenli kampüs deneyimi için her ilan yayınlanmadan önce kontrol edilir.
            </p>
          </li>
          <li className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--canvas)] text-[var(--forest)]">
                <CheckCircle2 size={20} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-[var(--forest-light)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--forest)]">
                3. Adım
              </span>
            </div>
            <h3 className="mt-3 text-base font-extrabold tracking-tight text-[var(--ink)]">
              Onaylanınca yayına girer
            </h3>
            <p className="mt-1.5 text-sm text-[var(--muted)] break-words">
              İhtiyacı olan öğrenci talip olur, kampüste ortak bir alanda buluşursunuz.
            </p>
          </li>
        </ol>
      </section>

      {samples.length > 0 && (
        <section aria-labelledby="campus-sample-title" className="campus-landing-section">
          <div className="campus-landing-section__header">
            <div>
              <h2 id="campus-sample-title">Örnek ilanlar</h2>
              <p>Temsili örnekler. Gerçek kampüs ilanlarına göz atmak için Keşfet’e geç; talip olmak ve mesaj için öğrenci e-postanla giriş yap.</p>
            </div>
            <ButtonLink href="/kesfet" variant="secondary">
              Kampüs ilanları <ArrowRight size={17} aria-hidden="true" />
            </ButtonLink>
          </div>
          <ListingGrid className={samples.length === 4 ? "campus-listing-grid--landing" : undefined}>
            {samples.map((listing) => <ListingPreviewCard key={listing.id} listing={listing} />)}
            {samples.length === 4 && (
              <aside className="campus-landing-promo">
                <BookOpen size={28} aria-hidden="true" />
                <h3>Kitabın el değiştirsin.</h3>
                <p>Artık kullanmadığın ders kitabını ihtiyacı olana ver ya da takas et.</p>
                <ButtonLink href="/ilan/yeni"><Plus size={18} aria-hidden="true" /> İlan ver</ButtonLink>
              </aside>
            )}
          </ListingGrid>
        </section>
      )}

      <footer className="campus-landing-footer">
        <ShieldCheck size={19} aria-hidden="true" />
        <p>Bağımsız bir kampüs platformudur. Akdeniz Üniversitesi’nin resmî hizmeti değildir.</p>
      </footer>
    </PageContainer>
  );
}
