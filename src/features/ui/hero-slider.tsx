'use client';

import {
  ArrowRight,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Compass,
  FileText,
  NotebookText,
  Pause,
  Play,
  Plus,
  Ruler,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';

type HeroSlide = {
  readonly id: string;
  readonly eyebrow: string;
  readonly headingLead: string;
  readonly headingHighlight: string;
  readonly description: string;
  readonly visual: ReactNode;
};

function SlideOneVisual() {
  return (
    <div className="relative flex h-full w-full items-center justify-center p-2" aria-hidden="true">
      <svg
        viewBox="0 0 280 220"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        focusable="false"
      >
        <defs>
          <pattern id="hero-grid-1" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" stroke="#62dcc4" strokeWidth="0.6" strokeOpacity="0.45" />
          </pattern>
        </defs>
        <rect width="280" height="220" fill="url(#hero-grid-1)" />
        <ellipse
          cx="140"
          cy="112"
          rx="106"
          ry="74"
          transform="rotate(-12 140 112)"
          stroke="#62dcc4"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
      </svg>

      <div className="relative grid w-full max-w-[272px] grid-cols-2 gap-3">
        <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0b2345] p-3.5 shadow-sm">
          <span className="grid h-9 w-9 place-items-center rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--navy)]">
            <BookOpen size={19} strokeWidth={2} />
          </span>
          <div className="mt-4 space-y-1.5">
            <span className="block h-1.5 w-16 rounded-full bg-white/85" />
            <span className="block h-1.5 w-11 rounded-full bg-[#62dcc4]/75" />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0f2c54] p-3.5 shadow-sm">
          <span className="grid h-9 w-9 place-items-center rounded-[var(--radius-control)] bg-[#173966] text-[var(--support)]">
            <NotebookText size={19} strokeWidth={1.9} />
          </span>
          <div className="mt-4 space-y-1.5">
            <span className="block h-1.5 w-14 rounded-full bg-white/80" />
            <span className="block h-1.5 w-10 rounded-full bg-white/40" />
          </div>
        </div>

        <div className="col-span-2 flex items-center justify-between rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#081d3a] px-3.5 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[var(--radius-control)] bg-[#14335c] text-[var(--support)]">
              <FileText size={17} strokeWidth={1.9} />
            </span>
            <div className="space-y-1">
              <span className="block h-1.5 w-20 rounded-full bg-white/85" />
              <span className="block h-1.5 w-12 rounded-full bg-[#dce6f2]/55" />
            </div>
          </div>
          <span className="grid h-8 w-8 place-items-center rounded-[var(--radius-control)] border border-[#2d4a6e] bg-[#0e294e] text-[var(--support)]">
            <Cloud size={17} strokeWidth={1.9} />
          </span>
        </div>
      </div>
    </div>
  );
}

function SlideTwoVisual() {
  return (
    <div className="relative flex h-full w-full items-center justify-center p-2" aria-hidden="true">
      <svg
        viewBox="0 0 280 220"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        focusable="false"
      >
        <circle cx="210" cy="48" r="56" stroke="#62dcc4" strokeWidth="1.2" strokeOpacity="0.5" />
        <circle cx="72" cy="176" r="44" stroke="#ff9000" strokeWidth="1.2" strokeOpacity="0.45" />
      </svg>

      <div className="relative flex w-full max-w-[272px] items-stretch gap-3">
        <div className="flex flex-1 flex-col justify-between rounded-[var(--radius-card)] border border-[#ffbe6b]/45 border-l-[6px] border-l-[var(--accent-border)] bg-[var(--accent)] p-4 text-[var(--navy)]">
          <BookOpen size={28} strokeWidth={1.9} />
          <div className="mt-6 space-y-2">
            <span className="block h-1.5 w-full rounded-full bg-[var(--navy)]/60" />
            <span className="block h-1.5 w-3/4 rounded-full bg-[var(--navy)]/40" />
            <span className="block h-1.5 w-1/2 rounded-full bg-[var(--navy)]/30" />
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0b2345] p-4">
          <div className="flex items-center justify-between">
            <span className="grid h-9 w-9 place-items-center rounded-[var(--radius-control)] bg-[#14335c] text-[var(--support)]">
              <NotebookText size={19} strokeWidth={1.9} />
            </span>
            <FileText size={18} className="text-[#dce6f2]/75" strokeWidth={1.8} />
          </div>
          <div className="mt-5 space-y-2">
            <span className="block h-1.5 w-full rounded-full bg-white/80" />
            <span className="block h-1.5 w-5/6 rounded-full bg-[#62dcc4]/75" />
            <span className="block h-1.5 w-2/3 rounded-full bg-white/45" />
            <span className="block h-1.5 w-4/5 rounded-full bg-white/30" />
          </div>
        </div>
      </div>
    </div>
  );
}

function SlideThreeVisual() {
  return (
    <div className="relative flex h-full w-full items-center justify-center p-2" aria-hidden="true">
      <svg
        viewBox="0 0 280 220"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        focusable="false"
      >
        <path d="M24 180 H256 M48 28 V192" stroke="#62dcc4" strokeWidth="1.2" strokeOpacity="0.55" />
        <path d="M48 48 H60 M48 76 H56 M48 104 H60 M48 132 H56 M48 160 H60" stroke="#62dcc4" strokeWidth="1.2" />
      </svg>

      <div className="relative grid w-full max-w-[272px] grid-cols-2 gap-3">
        <div className="flex items-center gap-2.5 rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0b2345] p-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[#14335c] text-[var(--support)]">
            <Compass size={19} strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-1.5 w-12 rounded-full bg-white/80" />
            <span className="block h-1.5 w-8 rounded-full bg-[#62dcc4]/70" />
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0b2345] p-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--navy)]">
            <Ruler size={19} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-1.5 w-12 rounded-full bg-white/80" />
            <span className="block h-1.5 w-9 rounded-full bg-white/45" />
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#0f2c54] p-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[#173966] text-[var(--support)]">
            <Calculator size={19} strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-1.5 w-12 rounded-full bg-white/80" />
            <span className="block h-1.5 w-8 rounded-full bg-white/45" />
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-[var(--radius-card)] border border-[#2d4a6e] bg-[#081d3a] p-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[#14335c] text-[var(--support)]">
            <Cloud size={19} strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-1.5 w-12 rounded-full bg-white/80" />
            <span className="block h-1.5 w-10 rounded-full bg-[#62dcc4]/70" />
          </div>
        </div>
      </div>
    </div>
  );
}

const HERO_SLIDES: readonly HeroSlide[] = [
  {
    id: 'solidarity',
    eyebrow: 'Akdeniz Üniversitesi · Akademik Dayanışma',
    headingLead: 'Sende durmasın, ',
    headingHighlight: 'geleceğe ulaşsın.',
    description:
      'Mühendislik Fakültesi öğrencileri ve mezunları arasında karşılıksız kitap, ders notu, araç gereç ve dijital kaynak paylaşımı.',
    visual: <SlideOneVisual />,
  },
  {
    id: 'books-notes',
    eyebrow: 'Kitaplar ve Ders Notları',
    headingLead: 'Bilgini ',
    headingHighlight: 'bir sonraki nesle aktar.',
    description:
      'Dönem sonunda rafta kalan ders kitapların ve özenle hazırladığın notların yeni öğrencilere yol göstersin.',
    visual: <SlideTwoVisual />,
  },
  {
    id: 'tools-digital',
    eyebrow: 'Araç Gereç ve Dijital Kaynaklar',
    headingLead: 'Kullanmadığın araçlar ',
    headingHighlight: 'başkasına yeter.',
    description:
      'Pergel, T cetveli, hesap makinesi ve paylaşıma uygun dijital kaynaklarını kampüs topluluğuyla buluştur.',
    visual: <SlideThreeVisual />,
  },
];

const AUTO_ADVANCE_MS = 6500;

export function HeroSlider() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusedWithin, setIsFocusedWithin] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(true);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches);
    syncPreference();
    mediaQuery.addEventListener('change', syncPreference);
    return () => mediaQuery.removeEventListener('change', syncPreference);
  }, []);

  const goToNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length);
  }, []);

  const goToPrevious = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }, []);

  const shouldAutoAdvance = !prefersReducedMotion && !isPaused && !isHovered && !isFocusedWithin;

  useEffect(() => {
    if (!shouldAutoAdvance) return;
    const timer = window.setInterval(goToNext, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [shouldAutoAdvance, goToNext]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPrevious();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNext();
    }
  }

  function handleBlurCapture(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocusedWithin(false);
    }
  }

  const slide = HERO_SLIDES[activeIndex] ?? HERO_SLIDES[0];

  return (
    <section
      className="campus-hero block"
      aria-roledescription="carousel"
      aria-label="Kampüs360 öne çıkanlar"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocusedWithin(true)}
      onBlurCapture={handleBlurCapture}
      onKeyDown={handleKeyDown}
    >
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={`${activeIndex + 1} / ${HERO_SLIDES.length}`}
        className="grid items-center gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:gap-10 lg:px-12 lg:py-11"
      >
        <div className="min-w-0">
          <p className="campus-hero__eyebrow">
            <span aria-hidden="true" />
            {slide.eyebrow}
          </p>
          <h1 className="break-words !leading-[1.12]">
            {slide.headingLead}
            <em>{slide.headingHighlight}</em>
          </h1>
          <p className="mt-3 max-w-[48ch] text-sm leading-relaxed text-[#dce6f2] sm:mt-4 sm:text-base">
            {slide.description}
          </p>
          <div className="campus-hero__actions mt-5 sm:mt-6">
            <ButtonLink href="/ilan/yeni" variant="primary">
              <Plus size={18} aria-hidden="true" />
              İlan paylaş
            </ButtonLink>
            <ButtonLink href="/kesfet" variant="on-dark">
              İlanları keşfet
              <ArrowRight size={18} aria-hidden="true" />
            </ButtonLink>
          </div>
        </div>

        <div className="hidden min-h-[210px] items-center justify-center rounded-[var(--radius-card)] border border-[#1d395e] bg-[var(--navy-deep)]/65 p-4 md:flex">
          {slide.visual}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-[var(--navy-deep)]/55 px-3 py-2 sm:px-7 lg:px-12">
        <div className="flex items-center gap-0.5" role="group" aria-label="Slayt seçimi">
          {HERO_SLIDES.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`${index + 1}. slayt`}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => setActiveIndex(index)}
                className="grid min-h-[44px] min-w-[44px] cursor-pointer place-items-center rounded-[var(--radius-control)] transition-colors hover:bg-white/10"
              >
                <span
                  aria-hidden="true"
                  className={
                    isActive
                      ? 'h-2.5 w-7 rounded-full bg-[var(--support)]'
                      : 'h-2.5 w-2.5 rounded-full bg-white/45'
                  }
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Oynat' : 'Duraklat'}
            onClick={() => setIsPaused((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#9bb1cc] bg-[var(--navy)] px-2.5 text-xs font-bold text-white transition-colors hover:bg-[var(--navy-deep)] sm:px-3"
          >
            {isPaused ? (
              <Play size={15} aria-hidden="true" />
            ) : (
              <Pause size={15} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isPaused ? 'Oynat' : 'Duraklat'}</span>
          </button>

          <button
            type="button"
            aria-label="Önceki slayt"
            onClick={goToPrevious}
            className="grid min-h-[44px] min-w-[44px] cursor-pointer place-items-center rounded-[var(--radius-control)] border border-[#9bb1cc] bg-[var(--navy)] text-white transition-colors hover:bg-[var(--navy-deep)]"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="Sonraki slayt"
            onClick={goToNext}
            className="grid min-h-[44px] min-w-[44px] cursor-pointer place-items-center rounded-[var(--radius-control)] border border-[#9bb1cc] bg-[var(--navy)] text-white transition-colors hover:bg-[var(--navy-deep)]"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
