# ADR-012 — Guest browsing of listings (read-only, signed-out)
Date: 2026-12-08. Status: accepted (owner decision). Reverses the earlier rule "listings are members-only; visitors see only synthetic examples" (ARCHITECTURE.md, README). Forum guest browsing is decided and implemented in the forum package; see ADR-010 for the forum rules.

## Context
A first-time visitor could not see a single real listing before creating an account, so nobody could judge whether
the marketplace is worth joining. The owner decided that signed-out visitors may browse listings, while everything
that writes or is personal stays behind the verified student login.

## Decision
Signed-out visitors are `GuestViewer`s (`src/lib/viewer.ts`): read-only, bound to ONE campus (`DEFAULT_CAMPUS_SLUG`,
otherwise the first campus by slug; the pilot has exactly one). A signed-in account without a profile is treated as a guest.

What a guest CAN see
- `/kesfet` (search, filters, sorting, pagination) and `/ilan/[id]`, plus the read APIs behind them:
  `GET /api/listings`, `GET /api/listings/[id]`, `GET /api/images/[id]`, `GET /api/metadata`.
- Only listings of the default campus with status `ACTIVE`. This is exactly what a member sees of other people's
  listings; `DRAFT`, `ARCHIVED`, `HIDDEN` and owned-only states never appear, and `RESERVED`/`SOLD` stay visible only to
  the two parties of the accepted offer (so not to guests either). Photos only of listings the guest may see.
- Per listing: title, description, price and price mode, condition, course and department names, photos, creation/update
  time, status, and the seller's display name (the same name members see).

What a guest can NOT see or do
- No seller user id, profile id, e-mail or profile link (`/profil/[id]` stays members-only and shows the login card);
  no `isOwner`, `isFavorite`, `canMessage`, `hasAcceptedOffer`, no offers, conversations, blocks, reports or moderation state.
  The guest DTO type (`GuestListingDetailDTO`) does not contain these fields and uses separate Prisma selects, so the
  data is never loaded rather than filtered out afterwards.
- No writes: favorites, messages, offers, reports, listing create/edit/publish/state, photo upload, profile, blocks all
  keep `requireActor` and answer 401. Member pages (`/ilan/yeni`, `/ilan/[id]/duzenle`, `/mesajlar`, `/mesajlar/[id]`,
  `/kaydedilenler`, `/bildirimler`, `/profil`, `/profil/[id]`, `/profil/ilanlarim`, `/ayarlar`, `/forum/yeni`) do not
  redirect signed-out visitors any more: see "Navigation and page gates" below.
- The UI replaces favorite, message/offer and report controls with a "giriş yap" call to action linking to
  `/giris?next=<current path>` (validated by `safeReturnPath`). The page tells the client it is a guest through a
  server-provided `viewerKind` prop, so no 401 is ever provoked.

## Navigation and page gates (amendment, 2026-12-08)
The owner found the reduced guest navigation (Keşfet, Forum, Giriş yap) confusing for first-time visitors. The navigation
is now identical for everyone: header and mobile bottom bar show the member items (mobile: Keşfet, Forum, İlan ver,
Mesajlar, Profil; header incl. heart and bell) whether or not anyone is signed in. There is no guest variant of the
bars (`guest` props, `guestHeaderItems`, `guestMobileItems` and the login item are gone), and `Shell` no longer looks up
the viewer, so the root layout does not read the session and is static again (pages that need the session are dynamic
themselves).

Permission is enforced by the page. A member-only page, when nobody is signed in, renders the normal shell with a
`LoginRequired` card (`src/components/login-required.tsx`): heading "<what> için giriş yap", "Bu sayfa kampüs e-postanla
giriş yapan üyelere açık.", primary "Giriş yap" to `/giris?next=<path incl. query>` (`loginHref`/`safeReturnPath`) and
"Keşfet'e dön". The gate runs before any data access: no member API call (so no 401 in the console), no member data in
the HTML, still `noindex`. Server helper: `getCampusPageActor(path)` returns the `Actor` or `null` (signed out); a
signed-in account without a profile still redirects to `/profil/olustur?next=`. `/profil/olustur` and `/yonetim` keep
redirecting to `/giris` (onboarding and staff entry points, not destinations a visitor navigates to), and `/ilanlarim`
remains a redirect to `/profil/ilanlarim`. Guests never reach a client component that calls a member API.

## Privacy rationale
Campus listings are public classifieds by nature (the seller chose to publish them) and carry no contact data: contact
happens only inside the platform, after login, between verified students. The display name is the only personal field
and members already see it. Exact location and phone numbers do not exist in the data model. Listing photos are not
public URLs: they are still streamed by `/api/images/[id]` with `Cache-Control: private, no-store`, and only when the
listing is guest-visible. Moderation and report state never leaves the member/admin code paths.

## Scraping mitigation
Guest reads are rate limited per client IP in the shared durable limiter (`src/lib/rate-limit.ts`):
`guestRead` 120 requests/minute for JSON endpoints, `guestImage` 600/minute for photos (one explore page loads up to 20
photos). Exceeding answers 429 with `Retry-After`. Members are not charged. The client IP comes only from
`AUTH_TRUSTED_IP_HEADER` (`clientRateIdentity`, the same helper as OTP limits); `X-Forwarded-For` and friends are
ignored. Without that header all guests share one conservative bucket, which is why production must set it (the startup
warning already exists). This slows bulk scraping; it does not make scraping impossible and listing text is not secret.

## SEO
Unchanged: every guest page stays `noindex, nofollow`, `robots.txt` disallows `/kesfet` and the sitemap lists only `/`.
Opening listings to search engines (public canonical URLs, structured data, server-rendered content, takedown policy)
is a separate decision.

## Multi-campus follow-up
Guests are pinned to one campus because there is no campus selector and no per-visitor campus signal. When more than one
campus is activated this needs a product decision (campus picker or subdomain per campus) before guest browsing stays on;
until then `DEFAULT_CAMPUS_SLUG` is the single switch, and unsetting it falls back to the first campus by slug.

## Consequences
- The landing page and README no longer say that visitors only see synthetic examples; the landing sample cards stay as illustrations.
- Every new READ path must accept `Viewer` and use `listingVisibleTo`; every new write path keeps `Actor`.
- Tests: `tests/integration/guest-read.test.ts` (visibility by status, campus isolation, leaked fields, 401 on every
  non-public API method, 429), `tests/unit/guest-read.test.ts`, `tests/e2e/guest.spec.ts`, `tests/e2e/guest-gates.spec.ts` (nav identical, gate cards, 360/1440), `tests/unit/login-required.test.ts`, updated `tests/e2e/security.spec.ts`.
