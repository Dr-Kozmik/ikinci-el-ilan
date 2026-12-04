import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export type DemoBookSpec = {
  slug: string;
  filename: string;
  courseCode: string;
  titleLines: readonly string[];
  subtitle: string;
  department: string;
  editionNote: string;
  coverPrimary: string;
  coverSecondary: string;
  accent: string;
  textOnCover: string;
  deskTone: 'warm-oak' | 'light-birch' | 'walnut-light' | 'linen-desk';
  angleDeg: number;
  motif: 'thermo' | 'beam' | 'flow' | 'matrix' | 'graph' | 'molecule';
  bookmarkColor: string;
};

export const DEMO_BOOKS: readonly DemoBookSpec[] = [
  {
    slug: 'termodinamik-2',
    filename: 'termodinamik-2.webp',
    courseCode: 'MAK-202',
    titleLines: ['Termodinamik II'],
    subtitle: 'Çevrimler, Ekserji ve Gaz Karışımları',
    department: 'Makine Mühendisliği',
    editionNote: 'Ders Kitabı · Temiz Nüsha',
    coverPrimary: '#163C32',
    coverSecondary: '#215447',
    accent: '#D9EF83',
    textOnCover: '#F8FAF8',
    deskTone: 'warm-oak',
    angleDeg: -2.2,
    motif: 'thermo',
    bookmarkColor: '#D9EF83',
  },
  {
    slug: 'mukavemet-1',
    filename: 'mukavemet-1.webp',
    courseCode: 'MAK-201',
    titleLines: ['Mukavemet I'],
    subtitle: 'Gerilme, Şekil Değiştirme ve Eğilme',
    department: 'Makine Mühendisliği',
    editionNote: 'Mühendislik Ders Kitabı',
    coverPrimary: '#1D3557',
    coverSecondary: '#2A4A77',
    accent: '#F4D35E',
    textOnCover: '#F7F9FC',
    deskTone: 'light-birch',
    angleDeg: 1.8,
    motif: 'beam',
    bookmarkColor: '#E76F51',
  },
  {
    slug: 'akiskanlar-mekanigi',
    filename: 'akiskanlar-mekanigi.webp',
    courseCode: 'MAK-301',
    titleLines: ['Akışkanlar', 'Mekaniği'],
    subtitle: 'Temel İlkeler ve Boru Akışları',
    department: 'Makine Mühendisliği',
    editionNote: 'Uygulamalı Ders Kitabı',
    coverPrimary: '#164E63',
    coverSecondary: '#1E6680',
    accent: '#99F6E4',
    textOnCover: '#F4FBFD',
    deskTone: 'walnut-light',
    angleDeg: -1.4,
    motif: 'flow',
    bookmarkColor: '#99F6E4',
  },
  {
    slug: 'lineer-cebir',
    filename: 'lineer-cebir.webp',
    courseCode: 'MAT-104',
    titleLines: ['Lineer Cebir'],
    subtitle: 'Vektör Uzayları, Matrisler ve Özdeğerler',
    department: 'Matematik · Temel Bilimler',
    editionNote: 'Çözümlü Alıştırmalar',
    coverPrimary: '#6B2737',
    coverSecondary: '#863448',
    accent: '#F6E2B3',
    textOnCover: '#FDF9F5',
    deskTone: 'linen-desk',
    angleDeg: 2.3,
    motif: 'matrix',
    bookmarkColor: '#F6E2B3',
  },
  {
    slug: 'veri-yapilari',
    filename: 'veri-yapilari.webp',
    courseCode: 'BM-204',
    titleLines: ['Veri Yapıları', 've Algoritmalar'],
    subtitle: 'Ağaçlar, Graflar ve Karmaşıklık Analizi',
    department: 'Bilgisayar Mühendisliği',
    editionNote: 'Ders Kitabı · İkinci Baskı',
    coverPrimary: '#262B3D',
    coverSecondary: '#373F58',
    accent: '#C5F34B',
    textOnCover: '#F6F7FB',
    deskTone: 'light-birch',
    angleDeg: -1.9,
    motif: 'graph',
    bookmarkColor: '#C5F34B',
  },
  {
    slug: 'genel-kimya-1',
    filename: 'genel-kimya-1.webp',
    courseCode: 'KIM-101',
    titleLines: ['Genel Kimya I'],
    subtitle: 'Atomik Yapı, Bağlar ve Kimyasal Denge',
    department: 'Mühendislik ve Fen Bilimleri',
    editionNote: 'Temel Ders Kitabı',
    coverPrimary: '#465827',
    coverSecondary: '#5B7233',
    accent: '#FDE68A',
    textOnCover: '#FAFBF7',
    deskTone: 'warm-oak',
    angleDeg: 1.5,
    motif: 'molecule',
    bookmarkColor: '#FDE68A',
  },
];

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function deskPalette(tone: DemoBookSpec['deskTone']) {
  switch (tone) {
    case 'warm-oak':
      return { base1: '#DEC5A4', base2: '#C7A67E', grain: '#A47E53', plank: '#B38E63' };
    case 'light-birch':
      return { base1: '#EAE0D2', base2: '#D8C8B4', grain: '#BBA68C', plank: '#C7B49B' };
    case 'walnut-light':
      return { base1: '#D2B89B', base2: '#B59472', grain: '#8E6D4D', plank: '#9F7C5A' };
    case 'linen-desk':
      return { base1: '#E7E3DC', base2: '#D5CFC5', grain: '#BDB6AA', plank: '#C6BFB3' };
  }
}

function renderMotif(motif: DemoBookSpec['motif'], accent: string): string {
  switch (motif) {
    case 'thermo':
      return `
        <g opacity="0.22" stroke="${accent}" fill="none" stroke-width="2.5">
          <path d="M 415 510 C 485 450, 560 440, 740 480" />
          <path d="M 415 550 C 495 480, 580 475, 740 520" />
          <path d="M 415 590 C 505 515, 600 510, 740 560" />
          <path d="M 455 445 L 455 615 L 725 615" stroke-dasharray="6 6" opacity="0.7" />
          <circle cx="520" cy="482" r="6" fill="${accent}" />
          <circle cx="660" cy="512" r="6" fill="${accent}" />
        </g>`;
    case 'beam':
      return `
        <g opacity="0.24" stroke="${accent}" fill="none" stroke-width="2.5">
          <line x1="425" y1="535" x2="735" y2="535" stroke-width="5" />
          <polygon points="455,538 438,572 472,572" />
          <polygon points="705,538 688,572 722,572" />
          <path d="M 455 535 Q 580 595 705 535" stroke-dasharray="8 6" />
          <line x1="580" y1="455" x2="580" y2="522" stroke-width="3" />
          <polyline points="569,508 580,524 591,508" stroke-width="3" />
        </g>`;
    case 'flow':
      return `
        <g opacity="0.24" stroke="${accent}" fill="none" stroke-width="2.5">
          <path d="M 410 475 C 490 475, 515 445, 580 445 C 645 445, 670 475, 745 475" />
          <path d="M 410 510 C 485 510, 520 480, 580 480 C 640 480, 675 510, 745 510" />
          <path d="M 410 545 C 485 545, 520 575, 580 575 C 640 575, 675 545, 745 545" />
          <path d="M 410 580 C 490 580, 515 610, 580 610 C 645 610, 670 580, 745 580" />
          <circle cx="580" cy="527" r="28" fill="${accent}" fill-opacity="0.18" />
        </g>`;
    case 'matrix':
      return `
        <g opacity="0.24" stroke="${accent}" fill="none" stroke-width="2.4">
          <path d="M 455 460 L 435 460 L 435 605 L 455 605" stroke-width="3.5" />
          <path d="M 705 460 L 725 460 L 725 605 L 705 605" stroke-width="3.5" />
          <line x1="470" y1="532" x2="690" y2="532" stroke-dasharray="5 7" />
          <line x1="580" y1="468" x2="580" y2="598" stroke-dasharray="5 7" />
          <line x1="580" y1="532" x2="665" y2="480" stroke-width="3.2" />
          <line x1="580" y1="532" x2="650" y2="572" stroke-width="3.2" />
          <circle cx="665" cy="480" r="5" fill="${accent}" />
          <circle cx="650" cy="572" r="5" fill="${accent}" />
        </g>`;
    case 'graph':
      return `
        <g opacity="0.25" stroke="${accent}" fill="none" stroke-width="2.5">
          <line x1="580" y1="468" x2="495" y2="528" />
          <line x1="580" y1="468" x2="665" y2="528" />
          <line x1="495" y1="528" x2="452" y2="592" />
          <line x1="495" y1="528" x2="538" y2="592" />
          <line x1="665" y1="528" x2="622" y2="592" />
          <line x1="665" y1="528" x2="708" y2="592" />
          <circle cx="580" cy="468" r="14" fill="${accent}" fill-opacity="0.3" />
          <circle cx="495" cy="528" r="12" fill="${accent}" fill-opacity="0.22" />
          <circle cx="665" cy="528" r="12" fill="${accent}" fill-opacity="0.22" />
          <circle cx="452" cy="592" r="10" fill="${accent}" fill-opacity="0.18" />
          <circle cx="538" cy="592" r="10" fill="${accent}" fill-opacity="0.18" />
          <circle cx="622" cy="592" r="10" fill="${accent}" fill-opacity="0.18" />
          <circle cx="708" cy="592" r="10" fill="${accent}" fill-opacity="0.18" />
        </g>`;
    case 'molecule':
      return `
        <g opacity="0.24" stroke="${accent}" fill="none" stroke-width="2.5">
          <polygon points="540,475 588,502 588,556 540,583 492,556 492,502" />
          <polygon points="636,475 684,502 684,556 636,583 588,556 588,502" />
          <line x1="492" y1="502" x2="452" y2="480" />
          <line x1="684" y1="502" x2="722" y2="480" />
          <circle cx="540" cy="475" r="7" fill="${accent}" />
          <circle cx="588" cy="556" r="7" fill="${accent}" />
          <circle cx="684" cy="502" r="7" fill="${accent}" />
        </g>`;
  }
}

function buildBookSvg(spec: DemoBookSpec): string {
  const desk = deskPalette(spec.deskTone);
  const titleFontSize = spec.titleLines.length > 1 ? 44 : 48;
  const titleStartY = spec.titleLines.length > 1 ? 302 : 326;
  const titleMarkup = spec.titleLines
    .map(
      (line, idx) =>
        `<text x="412" y="${titleStartY + idx * 54}" font-family="Fira Sans, DejaVu Sans, sans-serif" font-size="${titleFontSize}" font-weight="700" fill="${spec.textOnCover}" letter-spacing="-0.6">${escapeXml(line)}</text>`,
    )
    .join('\n');

  const subtitleY = titleStartY + (spec.titleLines.length - 1) * 54 + 42;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  <defs>
    <linearGradient id="deskBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${desk.base1}" />
      <stop offset="100%" stop-color="${desk.base2}" />
    </linearGradient>
    <radialGradient id="sunlight" cx="18%" cy="12%" r="85%">
      <stop offset="0%" stop-color="#FFFDF6" stop-opacity="0.46" />
      <stop offset="55%" stop-color="#FFF7E6" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#2D1E12" stop-opacity="0.16" />
    </radialGradient>
    <linearGradient id="coverGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${spec.coverSecondary}" />
      <stop offset="52%" stop-color="${spec.coverPrimary}" />
      <stop offset="100%" stop-color="${spec.coverPrimary}" />
    </linearGradient>
    <linearGradient id="spineShade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.28" />
      <stop offset="18%" stop-color="#FFFFFF" stop-opacity="0.14" />
      <stop offset="48%" stop-color="#000000" stop-opacity="0.2" />
      <stop offset="68%" stop-color="#FFFFFF" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="pageEdgeRight" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#DDD5C6" />
      <stop offset="50%" stop-color="#F6F1E7" />
      <stop offset="100%" stop-color="#CFC6B5" />
    </linearGradient>
    <linearGradient id="pageEdgeBottom" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#E7DFD1" />
      <stop offset="60%" stop-color="#F7F2E9" />
      <stop offset="100%" stop-color="#CBC1AF" />
    </linearGradient>
    <pattern id="linen" width="8" height="8" patternUnits="userSpaceOnUse">
      <path d="M 0 4 L 8 4 M 4 0 L 4 8" stroke="#FFFFFF" stroke-opacity="0.035" stroke-width="1" />
    </pattern>
    <filter id="bookShadow" x="-20%" y="-20%" width="150%" height="150%">
      <feDropShadow dx="18" dy="28" stdDeviation="24" flood-color="#1E140B" flood-opacity="0.32" />
    </filter>
    <filter id="propShadow" x="-20%" y="-20%" width="150%" height="150%">
      <feDropShadow dx="6" dy="10" stdDeviation="8" flood-color="#1E140B" flood-opacity="0.2" />
    </filter>
  </defs>

  <!-- Desk surface -->
  <rect width="1200" height="900" fill="url(#deskBg)" />

  <!-- Subtle wooden desk planks & natural grain -->
  <g opacity="0.22" stroke="${desk.grain}" fill="none">
    <line x1="0" y1="185" x2="1200" y2="185" stroke="${desk.plank}" stroke-width="2" />
    <line x1="0" y1="435" x2="1200" y2="435" stroke="${desk.plank}" stroke-width="2" />
    <line x1="0" y1="690" x2="1200" y2="690" stroke="${desk.plank}" stroke-width="2" />
    <path d="M 0 65 Q 320 48, 640 72 T 1200 58" stroke-width="1.5" />
    <path d="M 0 125 Q 400 140, 820 116 T 1200 132" stroke-width="1.2" />
    <path d="M 0 260 Q 340 282, 700 250 T 1200 272" stroke-width="1.4" />
    <path d="M 0 345 Q 290 330, 620 356 T 1200 340" stroke-width="1.2" />
    <path d="M 0 520 Q 380 500, 760 534 T 1200 515" stroke-width="1.5" />
    <path d="M 0 615 Q 300 632, 690 605 T 1200 622" stroke-width="1.2" />
    <path d="M 0 775 Q 350 755, 740 788 T 1200 770" stroke-width="1.5" />
    <path d="M 0 845 Q 410 860, 830 835 T 1200 850" stroke-width="1.2" />
  </g>

  <!-- Subtle desk props: lined study notepad edge on top-left and wooden pencil on right -->
  <g transform="rotate(-11 110 140)" filter="url(#propShadow)" opacity="0.92">
    <rect x="-40" y="-20" width="250" height="310" rx="8" fill="#FAF7F0" stroke="#DDD6C7" stroke-width="1.5" />
    <g stroke="#CBD5E1" stroke-width="1.2" opacity="0.7">
      <line x1="-20" y1="45" x2="190" y2="45" />
      <line x1="-20" y1="80" x2="190" y2="80" />
      <line x1="-20" y1="115" x2="190" y2="115" />
      <line x1="-20" y1="150" x2="190" y2="150" />
      <line x1="-20" y1="185" x2="190" y2="185" />
      <line x1="-20" y1="220" x2="190" y2="220" />
      <line x1="-20" y1="255" x2="190" y2="255" />
    </g>
  </g>

  <g transform="translate(965 260) rotate(14)" filter="url(#propShadow)">
    <rect x="0" y="0" width="16" height="330" rx="3" fill="#2E3B35" />
    <rect x="0" y="0" width="16" height="24" rx="2" fill="#D4A373" />
    <rect x="0" y="20" width="16" height="10" fill="#B8C0C4" />
    <polygon points="0,330 16,330 8,364" fill="#E6C9A2" />
    <polygon points="5,352 11,352 8,364" fill="#22252A" />
  </g>

  <!-- Hardcover textbook centered on desk -->
  <g transform="rotate(${spec.angleDeg} 600 450)" filter="url(#bookShadow)">
    <!-- Back cover & page block depth -->
    <rect x="336" y="108" width="538" height="690" rx="14" fill="${spec.coverPrimary}" />
    <!-- Right page edge -->
    <polygon points="846,118 868,128 868,788 846,776" fill="url(#pageEdgeRight)" />
    <!-- Bottom page edge -->
    <polygon points="348,774 846,774 868,788 358,788" fill="url(#pageEdgeBottom)" />
    <g stroke="#B8AF9E" stroke-width="0.9" opacity="0.65">
      <line x1="851" y1="124" x2="851" y2="778" />
      <line x1="856" y1="126" x2="856" y2="781" />
      <line x1="861" y1="128" x2="861" y2="784" />
      <line x1="354" y1="779" x2="854" y2="779" />
      <line x1="357" y1="784" x2="862" y2="784" />
    </g>

    <!-- Bookmark ribbon peeking out from bottom -->
    <polygon points="690,774 718,774 718,828 704,814 690,828" fill="${spec.bookmarkColor}" />

    <!-- Front cover -->
    <rect x="328" y="96" width="520" height="680" rx="12" fill="url(#coverGrad)" />
    <rect x="328" y="96" width="520" height="680" rx="12" fill="url(#linen)" />

    <!-- Left spine hinge bevel -->
    <rect x="328" y="96" width="44" height="680" rx="10" fill="url(#spineShade)" />
    <line x1="364" y1="98" x2="364" y2="774" stroke="#000000" stroke-opacity="0.24" stroke-width="2" />
    <line x1="367" y1="98" x2="367" y2="774" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1.2" />

    <!-- Top accent band & course code pill -->
    <rect x="412" y="156" width="128" height="38" rx="19" fill="${spec.accent}" />
    <text x="476" y="181" text-anchor="middle" font-family="Fira Sans, DejaVu Sans, sans-serif" font-size="18" font-weight="700" fill="#171717" letter-spacing="0.8">${escapeXml(spec.courseCode)}</text>

    <line x1="412" y1="226" x2="796" y2="226" stroke="${spec.textOnCover}" stroke-opacity="0.2" stroke-width="1.5" />

    <!-- Course title & subtitle -->
    ${titleMarkup}
    <text x="412" y="${subtitleY}" font-family="Fira Sans, DejaVu Sans, sans-serif" font-size="21" font-weight="400" fill="${spec.textOnCover}" fill-opacity="0.84">${escapeXml(spec.subtitle)}</text>

    <!-- Subject geometric graphic motif -->
    ${renderMotif(spec.motif, spec.accent)}

    <!-- Bottom cover metadata (plain non-branded academic footer) -->
    <line x1="412" y1="670" x2="796" y2="670" stroke="${spec.textOnCover}" stroke-opacity="0.22" stroke-width="1.5" />
    <text x="412" y="706" font-family="Fira Sans, DejaVu Sans, sans-serif" font-size="18" font-weight="600" fill="${spec.textOnCover}" fill-opacity="0.92">${escapeXml(spec.department)}</text>
    <text x="412" y="734" font-family="Fira Sans, DejaVu Sans, sans-serif" font-size="15" font-weight="400" fill="${spec.textOnCover}" fill-opacity="0.68">${escapeXml(spec.editionNote)}</text>

    <!-- Subtle top-left cover sheen -->
    <rect x="328" y="96" width="520" height="680" rx="12" fill="none" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1.5" />
  </g>

  <!-- Warm natural daylight wash & subtle vignette -->
  <rect width="1200" height="900" fill="url(#sunlight)" />
</svg>`;
}

async function main() {
  const outDir = path.resolve(process.cwd(), 'public/assets/demo');
  await mkdir(outDir, { recursive: true });

  for (const book of DEMO_BOOKS) {
    const svg = buildBookSvg(book);
    const outPath = path.join(outDir, book.filename);
    const info = await sharp(Buffer.from(svg, 'utf8'))
      .resize(1200, 900)
      .webp({ quality: 86 })
      .toFile(outPath);
    console.info(
      `Generated ${path.relative(process.cwd(), outPath)} (${info.width}x${info.height}, ${info.size} bytes)`,
    );
  }
}

await main();
