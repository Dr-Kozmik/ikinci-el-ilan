# Profile, My Listings & Settings — API & Route Notes

## Missing APIs & Current Workarounds

1. **Blocked users list (`GET /api/blocks`)**
   - Only `PUT /api/blocks/[id]` exists (`src/app/api/blocks/[id]/route.ts`). There is no `GET /api/blocks` endpoint to list blocked users.
   - **Action taken:** Per scope instructions, the blocked users list is hidden in `/ayarlar` (`src/features/client/settings.tsx`). Blocking/unblocking a specific user is available on `/profil/[id]` via `PUT /api/blocks/[id]`.

2. **Public profile endpoint (`GET /api/profiles/[id]`)**
   - `src/app/api/profile/route.ts` only serves the authenticated user's own profile (`GET`/`POST`/`PATCH`). No public profile REST endpoint or service function exists yet.
   - **Action taken:** `src/app/profil/[id]/page.tsx` loads an allowlisted server-side DTO directly (verified campus member session required, same `universityId`, `emailVerifiedAt != null`, `user.banned == false`, strictly omitting email) plus the seller's `ACTIVE` listings via `listingCardSelect`/`toListingCard`.
   - **Follow-up:** If client-side refetching or external callers need public profiles, add `getPublicProfile(actor, id)` in `src/features/profiles/service.ts` and `GET /api/profiles/[id]`.

3. **Departments endpoint during onboarding (`GET /api/departments`)**
   - `GET /api/metadata` requires `requireActor()`, which returns `403 PROFILE_REQUIRED` before a new user creates their profile.
   - **Action taken:** `src/app/profil/page.tsx`, `src/app/profil/olustur/page.tsx`, and `src/app/ayarlar/page.tsx` load campus departments server-side via `getDepartments()` (which uses `requireVerifiedIdentity`) and pass them to the client forms.

4. **Agreement status on own listings cards (`GET /api/me/listings`)**
   - `ListingCardDTO` returned by `listOwnListings` omits `hasAcceptedOffer`.
   - **Impact:** On `/ilanlarim` and `/profil/ilanlarim`, `ACTIVE` listing cards show `Rezerve et`, `Satıldı`, and `Arşivle` actions. Server policy in `POST /api/listings/[id]/state` still enforces invariants (`409 AGREEMENT_REQUIRED` if reserving without an accepted offer, `409 AGREEMENT_EXISTS` if archiving with an accepted offer), and the UI surfaces those server error messages cleanly.
   - **Follow-up:** Adding optional `hasAcceptedOffer?: boolean` to `listOwnListings` DTO would let the UI conditionally show `Rezerve et` / `Anlaşmayı iptal et` on `ACTIVE` cards without an extra detail request.

5. **Return-path allowlist for `/ilanlarim` (`src/features/auth/policy.ts`)**
   - `safeReturnPath` currently allows `/profil/ilanlarim` (via `/profil/...`) and `/ilan/...`, but does not allow `/ilanlarim` (it falls back to `/kesfet`).
   - **Action taken:** Both `/ilanlarim` (`src/app/ilanlarim/page.tsx`) and `/profil/ilanlarim` (`src/app/profil/ilanlarim/page.tsx`) render `MyListings`. Unauthorized redirects from `/ilanlarim` pass `next=/profil/ilanlarim` so users return directly to their listings after OTP verification until `/ilanlarim` is added to `safeReturnPath`.

6. **Account deletion / data export request endpoint**
   - No self-service privacy or account deletion endpoint exists yet. Per the no-inert-buttons rule, `/ayarlar` displays truthful privacy/campus verification information without a fake delete button.
