# Visual design system — Kampüs360 Academic Redesign (ADR-018)

> Supersedes the earlier forest/lime visual direction (ADR-005). Logo artwork (`public/brand/*`, the 360 mark paths in `src/app/icon.svg`) is unchanged; only the favicon's background square moved to the poster navy `#011a46`; all CSS tokens, UI primitives, shell, and screens use the academic navy / orange / turquoise / white palette.

## Design principles
- **Academic solidarity, not e-commerce**: calm, structured, editorial campus resource-sharing aesthetic for Akdeniz Üniversitesi Mühendislik Fakültesi students and graduates. Slogan: *"Sende durmasın, geleceğe ulaşsın."*
- **Restrained surfaces**: crisp white canvas (`#ffffff`) and subtle cool off-white surfaces (`#f7f8fa`), fine structural borders (`#e2e7ef`), zero heavy gradients, zero promotional clutter, zero fake ratings or badges.
- **Strict WCAG AA accessibility**: every foreground/background pair is defined in `src/features/ui/tokens.ts` and verified automatically by `tests/unit/design-contrast.test.ts`.

## Color tokens (`src/app/globals.css`, `src/features/ui/tokens.ts`)
Palette taken from the owner's printed 50x70 poster (2026-12): deep navy `#011a46` is the brand surface (header, hero, footer, mobile bottom nav), orange `#fc9000` is the "PAYLAŞ" / give / primary action colour, turquoise `#66e4c6` is the "FAYDALAN" / receive / secondary colour. Light content surfaces stay white with neutrals tinted from the poster navy.

| Token | Value | Role & contrast rules |
| --- | --- | --- |
| `--canvas` | `#ffffff` | Content background, cards, forms |
| `--surface` | `#f4f7fc` | Navy-tinted panels, empty states, step cards |
| `--border` | `#dce4f0` | Hairline dividers and card borders |
| `--control-border` | `#6b7a95` | Input & button boundaries (`4.3:1` white, `4.0:1` surface) |
| `--navy` | `#011a46` | Poster navy: header, hero, footer, bottom nav, headings and links on white (`17.0:1` with white) |
| `--navy-deep` | `#00112f` | Hover/pressed navy, hero control strip |
| `--navy-raised` | `#0a2a62` | Raised surfaces / active pills on navy (white `13.8:1`, turquoise `8.9:1`) |
| `--navy-line` | `#2b4c85` | Decorative hairlines on navy only (not a control boundary) |
| `--navy-soft` | `#e8eef8` | Light navy tint for hover states, badges, image placeholders |
| `--on-dark-muted` | `#d6e0f0` | Secondary text on navy (`12.8:1`) |
| `--on-dark-border` | `#8aa0c4` | Control borders on navy (`6.4:1`) |
| `--accent` | `#fc9000` | PAYLAŞ / primary CTA fill and orange headline line on navy (`7.4:1` on navy). **Text on it is always `--navy` (`7.4:1`); never white (`2.3:1`). Never as text on white (`2.3:1`).** |
| `--accent-hover` | `#e88400` | CTA hover (`6.3:1` with navy) |
| `--accent-border` | `#b06400` | CTA border (`4.5:1` on white) |
| `--accent-ink` | `#9a4f00` | Orange-family text on light surfaces (`6.0:1` white, `5.6:1` surface) |
| `--support` | `#66e4c6` | FAYDALAN / turquoise: highlights, active nav and focus ring on navy (`10.9:1`), fills with navy text. **Never text on white (`1.6:1`).** |
| `--support-soft` | `#e3f8f2` | Positive notices, outgoing chat bubbles |
| `--support-ink` | `#0b5e50` | Teal text on white (`7.7:1`) and on `--support-soft` (`7.0:1`) |
| `--ink` | `#0b1a33` | Body copy (`17.4:1`) |
| `--muted` | `#4b5a74` | Secondary metadata (`7.0:1` white, `6.5:1` surface) |
| `--critical` / `--critical-soft` | `#b02233` / `#fdf2f4` | Errors and destructive actions, kept red so they never read as the orange CTA |
| `--attention-soft` / `--attention-ink` | `#fff2dc` / `#7a4200` | Pending/attention badges (`7.3:1`) |
| `--focus` | `#011a46` | `:focus-visible` outline on light surfaces with a `--support` halo; on navy surfaces the outline is `--support` |

Usage: the landing hero headline is uppercase Montserrat with a white line and an orange line, as on the poster. Where give/receive appear (hero slide 1, "Nasıl çalışır?" steps 1 and 3) PAYLAŞ is orange and FAYDALAN is turquoise. The outline secondary button on navy (`campus-button--on-dark`) uses a turquoise border. The transactional e-mail template (`src/lib/mail-template.ts`) still uses the previous navy/orange/turquoise hex values.

## Shared UI & Typography
- Canonical shared UI entrypoint: `src/features/ui/index.ts` (re-exporting primitives from `src/components/ui`, design tokens from `src/features/ui/tokens.ts`, and landing sections).
- Font: Montserrat (poster typeface, SIL OFL) loaded with `next/font/google` (`latin` + `latin-ext`, normal + italic) in `src/app/layout.tsx`. The build downloads it and serves it from the app origin, so CSP `font-src 'self'` is unchanged; the `Kampüs` wordmark uses the bold italic. Fallback: system sans-serif. Full Turkish glyph support (`ç, ğ, ı, İ, ö, ş, ü`).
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
- **Mobile bottom navigation (`Ana menü`, `< 64rem`)** (navy bar, active tab turquoise): 5 tabs — `Keşfet`, `Forum`, `İlan paylaş` (orange `--accent` pill with `--navy` icon), `Mesajlar` (with unread badge), `Profil`. Safe-area aware, zero horizontal overflow from `360px` upward.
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
