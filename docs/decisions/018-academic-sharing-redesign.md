# ADR-018 — Kampüs360 academic sharing redesign, digital resources and design system

Date: 2026-12-17. Status: accepted (owner decisions noted; open items recorded under Open Decisions). Spec: `docs/specs/KAMPUS360_REDESIGN.md`. Supersedes the forest/lime visual direction of ADR-005 and the swap-mode / giveaway-vs-swap split of ADR-013; preserves ADR-012 guest browsing, ADR-013 masked identities / zero-price `Offer` / two-sided physical handover, ADR-016 password auth & moderated profile photos, and ADR-017 mandatory moderation.

## Context
Kampüs360 targets Akdeniz Üniversitesi Mühendislik Fakültesi students and graduates as an independent academic solidarity platform (*"Sende durmasın, geleceğe ulaşsın."*), not a secondhand marketplace or e-commerce site. After mandatory pre-publication moderation landed in ADR-017, the product owner requested a comprehensive redesign covering five areas:
1. Move from a book-only giveaway/swap visual identity to a calm, WCAG AA academic navy/orange/turquoise design system while keeping existing logo assets untouched for now.
2. Remove all commercial, pricing, barter/swap, and popularity/trending concepts from user-facing flows without destructively mutating legacy database rows or enum types.
3. Expand listings beyond textbooks to lecture notes, engineering equipment, digital academic files, and other academic materials, with safe private file upload/download integrated into ADR-017 moderation.
4. Expand member self-service (optional student/graduate status, class year, short bio, "Taleplerim" incoming/outgoing request management, in-settings password change, and confirmed account deletion).
5. Publish static informational and legal pages reflecting actual platform data flow, and expand campus department and forum starter catalogs additively.

## Options and Decisions

### 1. Logo, branding and visual design system
- **Logo assets unchanged**: Per explicit owner instruction (*"logo dosyaları kalsın şimdilik"*), existing logo and icon asset files (`src/app/icon.svg`, `public/*`) remain unchanged.
- **Academic palette & tokens**: Replaces the ADR-005 forest/lime palette (`--forest*`, `--lime*`) with semantic tokens in `src/app/globals.css` and `src/features/ui/tokens.ts` (documented in `docs/DESIGN.md`):
  - `--navy` (`#061832`): primary headings, links, icons, dark hero/header surfaces.
  - `--accent` (`#FF9000`): primary CTAs (`İlan paylaş`, `Onaya gönder`). Foreground MUST always be `--navy` (`7.8:1` contrast); white on `#FF9000` (`2.3:1`) is forbidden because it fails WCAG AA.
  - `--support` (`#62DCC4`): turquoise focus-ring companion and dark-surface highlight (`10.6:1` on `--navy`); never used as text on light surfaces (`--support-ink` `#0c5e52` is used on light surfaces for `>= 7.0:1`).
  - `--canvas` (`#FFFFFF`) and `--surface` (`#F7F8FA`): crisp white and cool off-white surfaces.
- **Poster palette addendum (2026-12-17)**: After the owner printed the 50x70 Kampüs360 poster, the token values were retuned to the poster (navy `#011a46`, orange `#fc9000`, turquoise `#66e4c6`, navy-tinted neutrals, Montserrat). Header, footer and mobile bottom nav became navy brand surfaces; structure, routes and ADR-012 navigation are unchanged. Current values and ratios live in `docs/DESIGN.md`; the values above are historical.
- **Shared primitives & automated contrast gate**: Shared UI primitives and tokens are consolidated under `src/features/ui`; `tests/unit/design-contrast.test.ts` verifies WCAG AA ratios for every token pair and guards against forest/lime CSS regressions.
- **Rejected alternative**: Generating a new logo/brand mark in this milestone was rejected to respect the owner's explicit deferral.

### 2. Free-only sharing and legacy swap/price listings
- **Server-enforced free sharing**: New and edited listings expose no price, barter/swap, or mode selector in the UI, and the server unconditionally enforces `priceMode = FREE` and `priceKurus = 0` (ignoring any client-supplied `priceMode` or `priceKurus`). Popular/trending/featured rankings and price/swap/giveaway badges are omitted across home, discover, cards, and detail screens.
- **Legacy records preserved**: Existing `SWAP`, `FIXED`, and `NEGOTIABLE` listing records in PostgreSQL are NOT automatically converted without explicit owner approval, and existing `PriceMode` enum values are retained (additive-only schema discipline).
- **Moderator handling of legacy swaps**: The admin review screen flags legacy `SWAP` listings with an *"Eski takas ilanı"* warning so moderators can reject them with a clear reason and invite the owner to resubmit as free sharing.
- **Rejected alternative**: A migration automatically rewriting `SWAP` rows to `FREE` was rejected because changing a listing's sharing intent without the owner's consent or the product owner's sign-off would violate user intent.

### 3. Academic categories, material model and reference catalogs
- **Categories and slugs**: `ListingCategory` gains `NOTES`, `EQUIPMENT`, `DIGITAL`, and `OTHER` alongside `BOOK`, mapped to URL slugs `kitaplar=BOOK`, `ders-notlari=NOTES`, `arac-gerecler=EQUIPMENT`, `dijital-kaynaklar=DIGITAL`, and `diger=OTHER`.
- **Physical vs. digital material type**: `Listing.materialType` uses new enum `ListingMaterialType` (`PHYSICAL | DIGITAL`, default `PHYSICAL`). `DIGITAL` category listings are always `DIGITAL`; `NOTES` may be `PHYSICAL` or `DIGITAL`. `Listing.condition` becomes nullable for digital items, while database check constraint `Listing_physical_condition_required` guarantees `condition IS NOT NULL` whenever `materialType = 'PHYSICAL'`.
- **Digital files & rights stamp**: New model `ListingFile` stores private digital attachments (`storageKey @unique`, `originalName`, `mimeType`, `sizeBytes`, `fileKind` in `PDF | DOCX | PPTX | XLSX | TXT | IMAGE`, `revisionState` reusing `ListingImageRevisionState`: `LIVE | PROPOSED | PROPOSED_DELETE`, `pendingSubmissionId`). `Listing.rightsConfirmedAt` is stamped server-side when the author ticks the mandatory copyright/sharing-rights confirmation on digital submission.
- **Additive department and forum starter catalogs**:
  - `prisma/campus-data.ts` (`ensureCampusReference`) additively registers the remaining official Akdeniz Üniversitesi Mühendislik Fakültesi departments (`BYM`, `CEV`, `EEM`, `GID`, `INS`, `JEO`, `MBM`, `YZVM` alongside `MAK`, `BM`, `MAT`, `KIM`; source: `muhendislik.akdeniz.edu.tr`) using `upsert(..., update: {})` so existing DB rows are never modified.
  - `prisma/forum-starter.ts` (`ensureStarterForumCategories`) additively inserts missing starter categories (`akademik-kaynaklar`, `muhendislik-projeleri-ve-takimlar`). Existing DB rows are never updated; legacy `kitap-ve-notlar` stays intact in place and can be renamed or archived later through `/yonetim/kategoriler`.

### 4. Digital file upload, download and moderation security
- **Upload caps and validation** (`src/features/listings/file-validation.ts`, `src/features/listings/files.ts`):
  - Maximum 5 active files per digital listing (`MAX_LISTING_FILES = 5`), minimum 1 file required before submission; maximum 20 MB (`20_971_520` bytes) per file enforced via streaming byte counting (+256 KB multipart overhead) and DB check constraint `ListingFile_size_bounds`.
  - Strict magic-byte validation: PDF (`%PDF-`), OOXML (`.docx`/`.pptx`/`.xlsx` validated as ZIP archives with bounded central directory inspection, expected `word/`/`ppt/`/`xl/` structure, and `[Content_Types].xml` main content-type verification), strict UTF-8 `.txt` (rejecting executable/archive/image signatures, NUL bytes, and control characters), and images (`.jpg`/`.jpeg`/`.png`/`.webp` verified by magic bytes and re-encoded through the existing `prepareListingImage` WebP/EXIF-stripping pipeline).
  - Extension/MIME mismatches are rejected (`415`); macro-enabled Office formats (`.docm`, `.pptm`, `.xlsm`, `.dotm`, `.potm`, `.xltm`, `macroenabled` MIME types, or `vbaProject` entries) are rejected (`415`).
  - Original filenames are sanitized (path separators, control chars, and invalid characters stripped; length capped) and paired with RFC 5987 encoding for downloads. Files are stored under unguessable private S3 keys (`listing-files/<uuid><ext>`) via `src/lib/storage.ts`; no public bucket or direct S3 URLs are exposed.
- **Authorized private downloads** (`GET /api/listings/[id]/files/[fileId]`):
  - Requires an authenticated, verified same-campus member (`requireActor`; guests receive `401` and see a sign-in prompt on the listing page).
  - Enforces ADR-017 visibility: non-owner, non-staff members may download only live files (`LIVE` or `PROPOSED_DELETE` while an edit is pending) on `APPROVED` public listings (`publicListingDetailWhere`); unapproved listings or `PROPOSED` files return `404`. Owners and campus moderators/admins may access files in any state for management and review.
  - Responses always send `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and are throttled via the shared rate limiter (`RATE_LIMITS.listingFileDownload`).
- **Digital interaction rules & ADR-017 EDIT revisions**:
  - Digital listings disable offers ("Talip ol"), reservation, and two-sided physical handover; detail pages expose file downloads and optional messaging.
  - Adding or removing files on an `APPROVED` listing is a significant edit under ADR-017: new files start `PROPOSED` and deletions of `LIVE` files transition to `PROPOSED_DELETE` (preserving at least 1 effective file and keeping the live file downloadable until approval). File lists are included in `ModerationSubmission` snapshots and downloadable in the admin review screen.
- **Rejected alternative**: Allowing guests to download digital files was rejected to limit abuse, scraping, and copyright exposure; guests may still read approved digital listing metadata under ADR-012.

### 5. No virus/malware scanning (deferred)
- Antivirus/malware scanning (e.g., ClamAV sidecar or cloud scanning API) is NOT implemented in this milestone. Strict format allowlisting, magic-byte/OOXML inspection, macro rejection, `Content-Disposition: attachment`, `nosniff`, and authenticated-only downloads reduce risk, but do not substitute for malware scanning on PDFs or Office documents. Integrating AV scanning is recorded as a pending owner/ops decision prior to public pilot launch.

### 6. Informational and legal pages (drafts)
- Static informational and policy routes are added: `/hakkimizda`, `/nasil-calisir`, `/sss`, `/iletisim` (`info@kampus360.online` via `mailto:`, no unauthenticated contact form), `/topluluk-kurallari`, `/gizlilik`, and `/kullanim-kosullari`, along with an updated 404 page and footer links retaining the independent-platform disclaimer.
- Privacy and terms pages describe the real platform data flow (campus email verification, masked names, moderated profile/listing photos, messages, private S3 storage, Hostinger SMTP, account deletion requests). All legal and policy texts are explicitly **drafts** pending project owner and legal review before live launch.

### 7. Profile fields, Taleplerim and password change
- **Optional academic profile fields**: `Profile` gains optional `studentStatus` (`STUDENT | GRADUATE`), `classYear` (`1..6`, forbidden for graduates via DB check constraint), and `bio` (max 280 chars). No user ratings, scores, or leaderboards are added.
- **Taleplerim (`/profil/talepler`)**: Dedicated member page with *"Gelen talepler"* and *"Gönderdiğim talepler"* tabs powered by `GET /api/me/offers?direction=incoming|outgoing`, reusing the ADR-013 `Offer` service (`amountKurus = 0`, single `ACCEPTED` agreement unique index, row locks, accept/reject/withdraw actions, masked names, chat links).
- **Settings password change & deletion confirmation (`/ayarlar`)**: Exposes Better Auth `POST /api/auth/change-password` inside the explicit auth allowlist with origin validation, rate limiting, and session rotation (`revokeOtherSessions`), and requires an explicit confirmation checkbox explaining data impact before submitting an account deletion request.

## Migrations
Both migrations are strictly additive — no enum values, columns, or tables are dropped, and existing rows remain intact:
1. `20261218000100_academic_categories`:
   - Extends `ListingCategory` with `NOTES`, `EQUIPMENT`, `DIGITAL`, `OTHER`.
   - Creates `ListingMaterialType` (`PHYSICAL`, `DIGITAL`) and `ListingFileKind` (`PDF`, `DOCX`, `PPTX`, `XLSX`, `TXT`, `IMAGE`).
   - Alters `Listing`: drops `NOT NULL` on `condition`, adds `materialType` (default `PHYSICAL`), adds `rightsConfirmedAt`, adds composite browse index `Listing_uni_mod_status_cat_mat_pub_id_idx`, and adds `CHECK ("materialType" = 'DIGITAL' OR "condition" IS NOT NULL)` (`Listing_physical_condition_required`).
   - Creates `ListingFile` with unique `storageKey`, foreign keys to `Listing` (`ON DELETE CASCADE`) and `ModerationSubmission` (`ON DELETE SET NULL`), and `CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 20971520)` (`ListingFile_size_bounds`).
2. `20261218000200_profile_fields`:
   - Creates `StudentStatus` (`STUDENT`, `GRADUATE`).
   - Adds nullable `studentStatus`, `classYear`, and `bio` to `Profile`.
   - Adds DB check constraints `Profile_classYear_bounds` (`1..6`), `Profile_graduate_no_classYear` (`studentStatus IS DISTINCT FROM 'GRADUATE' OR classYear IS NULL`), and `Profile_bio_length` (`char_length(bio) <= 280`).

## Consequences and Limits
- **Security**: Digital uploads rely on static format/structure checks and macro blocking without AV scanning; malicious non-macro payloads inside PDF/OOXML files are not inspected by an antivirus engine yet.
- **Storage & moderation ops**: Up to 5 files × 20 MB per digital listing increases private S3 usage and requires moderators to inspect attached files during approval and `EDIT` review.
- **Legacy data hygiene**: Legacy `SWAP`/`FIXED`/`NEGOTIABLE` listings and legacy `kitap-ve-notlar` forum rows remain in PostgreSQL until explicitly acted upon by the owner or admins; legacy non-draft listings migrated to `PENDING` under ADR-017 remain unapproved until `scripts/grandfather-approve-listings.ts` is explicitly authorized and run.
- **Legal readiness**: `/gizlilik`, `/kullanim-kosullari`, and `/topluluk-kurallari` are draft copy only and must not be treated as legally reviewed text for a public launch.
- **Graduates**: Graduates can set `studentStatus = GRADUATE` only if they already hold a verified `ogr.akdeniz.edu.tr` account; graduates without an active student address still cannot register.

## Open Decisions
The following items remain deferred and require explicit project owner (and where applicable legal/ops) decisions before public pilot launch:
1. **Graduate alternative verification** (*mezun alternatif doğrulaması*): how graduates without an active `ogr.akdeniz.edu.tr` mailbox can verify membership without collecting sensitive identity documents.
2. **Email notification preferences** (*e-posta bildirim tercihleri*): whether members can opt in/out of transactional or digest emails (also coupled with ADR-015/ADR-016 SMTP deliverability).
3. **Antivirus/malware scanning**: selecting and operating ClamAV or a cloud scanning pipeline for uploaded `ListingFile` objects before public pilot.
4. **Legal and privacy text sign-off**: owner and legal approval of the draft texts on `/gizlilik`, `/kullanim-kosullari`, `/topluluk-kurallari`, and informational pages.
5. **Legacy listing disposition**: owner decision on existing `SWAP` listings (bulk rejection/notice vs. per-item moderation) and on running `scripts/grandfather-approve-listings.ts` for pre-ADR-017 non-draft listings.
