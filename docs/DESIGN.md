# Visual design system — Kampüs360 Academic Redesign (ADR-018)

> Supersedes the earlier forest/lime visual direction (ADR-005). Logo/icon asset files (`src/app/icon.svg`, `public/*`) remain unchanged by owner decision; all CSS tokens, UI primitives, shell, and screens use the academic navy / orange / turquoise / white palette.

## Design principles
- **Academic solidarity, not e-commerce**: calm, structured, editorial campus resource-sharing aesthetic for Akdeniz Üniversitesi Mühendislik Fakültesi students and graduates. Slogan: *"Sende durmasın, geleceğe ulaşsın."*
- **Restrained surfaces**: crisp white canvas (`#ffffff`) and subtle cool off-white surfaces (`#f7f8fa`), fine structural borders (`#e2e7ef`), zero heavy gradients, zero promotional clutter, zero fake ratings or badges.
- **Strict WCAG AA accessibility**: every foreground/background pair is defined in `src/features/ui/tokens.ts` and verified automatically by `tests/unit/design-contrast.test.ts`.

## Color tokens (`src/app/globals.css`, `src/features/ui/tokens.ts`)
| Token | Value | Role & contrast rules |
| --- | --- | --- |
| `--canvas` | `#ffffff` | Primary page background, cards |
| `--surface` | `#f7f8fa` | Subtle neutral panels, search input, footer, empty states |
| `--border` | `#e2e7ef` | Structural hairline dividers and card borders |
| `--control-border` | `#707d8f` | Input & button boundaries (`>= 3:1` on both `--canvas` and `--surface`) |
| `--navy` | `#061832` | Primary headings, icons, links, dark hero & active tabs (`17.7:1` on white) |
| `--navy-deep` | `#041022` | Darker hover/active navy state |
| `--navy-soft` | `#edf2f8` | Light cool tint for hover states, active nav pills, neutral badges |
| `--accent` | `#ff9000` | Primary CTA buttons (`İlan paylaş`, `Onaya gönder`). **Foreground MUST always be `--navy` (`7.8:1`); NEVER white (`2.3:1`).** |
| `--accent-hover` | `#e68200` | Primary CTA hover (`6.4:1` with `--navy`) |
| `--accent-border` | `#c26d00` | Primary CTA border (`>= 3:1` on white) |
| `--accent-ink` | `#a35500` | High-contrast warm orange-amber text on light surfaces (wordmark `360`, `>= 5.1:1`) |
| `--support` | `#62dcc4` | Turquoise supporting accent: focus ring companion, dark-surface highlight (`10.6:1` on `--navy`). **NEVER use as text on light surfaces.** |
| `--support-soft` | `#e6f8f4` | Light turquoise tint for positive notices, outgoing chat bubbles, selected chips |
| `--support-ink` | `#0c5e52` | High-contrast teal-family text on white/surface/`--support-soft` (`>= 7.0:1`) |
| `--ink` | `#111827` | Primary body copy (`>= 16.8:1`) |
| `--muted` | `#505b6b` | Secondary metadata and hints (`>= 6.5:1` on white and surface) |
| `--critical` | `#b02233` | Validation errors, destructive actions (`>= 6.1:1` on white and `--critical-soft`) |
| `--critical-soft` | `#fdf2f4` | Light rose error tint |
| `--focus` | `#061832` | Keyboard `:focus-visible` outline paired with `0 0 0 4px var(--support)` (or `--support` outline on dark surfaces) |

## Shared UI & Typography
- Canonical shared UI entrypoint: `src/features/ui/index.ts` (re-exporting primitives from `src/components/ui`, design tokens from `src/features/ui/tokens.ts`, and landing sections).
- Font: Geist / system sans-serif stack with full Turkish glyph support (`ç, ğ, ı, İ, ö, ş, ü`).
- Spacing scale: `4 / 8 / 12 / 16 / 24 / 32 / 48px`; radii: `8px` controls, `12px` cards, `16px` hero/state banners.
- Motion: `160ms` transitions disabled under `prefers-reduced-motion: reduce`.
- Touch targets: minimum `44×44px` across interactive controls and mobile navigation.

## Responsive shell (Header, Mobile Nav, Footer)
- **Desktop header (`>= 64rem`)**:
  - Left: `Kampüs360` wordmark → `/`
  - Primary nav (`Ana bağlantılar`): `Ana Sayfa` (`/`), `Keşfet` (`/kesfet`), `Forum` (`/forum`)
  - Center: global search (`placeholder="Kitap, ders notu, araç gereç ara..."`) → `/kesfet?q=`
  - Right (`Hesap ve ilanlar`), hydrated safely via `GET /api/header-status` (always `200 OK`, `Cache-Control: private, no-store`):
    - **Member**: `Favoriler`, `Mesajlar` (with real unread count badge), `Bildirimler` (with real unread count badge), accessible `Profil` link + dropdown menu (`Profilim`, `İlanlarım`, `Favorilerim`, `Ayarlar`, plus `Yönetim paneli` for staff), and orange `İlan paylaş` CTA.
    - **Guest**: `Giriş yap`, `Kayıt ol`, and orange `İlan paylaş` CTA.
- **Mobile header (`< 64rem`)**: compact two-row layout (Row 1: wordmark + `Favoriler` heart + `Bildirimler` bell with unread badge; Row 2: search box) keeping chat composer visible at `390×450`.
- **Mobile bottom navigation (`Ana menü`, `< 64rem`)**: 5 tabs — `Keşfet`, `Forum`, `İlan paylaş` (orange `--accent` pill with `--navy` icon), `Mesajlar` (with unread badge), `Profil`. Safe-area aware, zero horizontal overflow from `360px` upward.
- **Footer (`SiteFooter`)**: `Hakkımızda`, `Nasıl çalışır?`, `SSS`, `İletişim`, `Topluluk kuralları`, `Gizlilik politikası`, `Kullanım koşulları`, plus the independent student platform disclaimer (*"Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi'nin resmî hizmeti değildir."*).

## Screen & feature guidelines
- **Home (`/`)**: 3-slide academic hero with pause/keyboard/reduced-motion support, 5 academic category cards (`Kitaplar`, `Ders notları`, `Araç gereçler`, `Dijital kaynaklar`, `Diğer akademik materyaller`), real approved latest listings (no synthetic cards), and transparent moderation-aware "Nasıl çalışır?" steps.
- **Discover (`/kesfet`)**: URL-backed filters (category, department, course, material type, physical condition, digital file kind), newest-first ordering, no price/swap/popularity controls.
- **Listing detail & editor (`/ilan/[id]`, `/ilan/yeni`, `/ilan/[id]/duzenle`)**: physical photos or digital file attachments with copyright confirmation, "Onaya gönder" submission flow (ADR-017), no prices/swap modes.
- **Chat (`/mesajlar/[id]`)**: incoming neutral surface bubbles, outgoing `--support-soft` bubbles, sticky composer above mobile keyboard, honest connection/delivery states.
- **Forum (`/forum`) & Admin (`/yonetim`)**: dedicated `forum.css` and `admin.css` using exclusively `--navy*`, `--accent*`, `--support*`, and neutral tokens.

## Verification
- Unit: `tests/unit/design-contrast.test.ts` (WCAG AA contrast + zero forest/lime CSS regression), `tests/unit/shell-navigation.test.ts`, `tests/unit/mail-template.test.ts`.
- Responsive E2E: verified across `360 / 390 / 768 / 1024 / 1440px` with zero horizontal overflow, `>= 44px` touch targets, and visible mobile keyboard chat composer.
