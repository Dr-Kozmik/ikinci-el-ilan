# Project state — 2026-12-17

## Owner deletion (ADR-019, branch feat/delete-listing-chat)
- Member request: delete a listing instead of only hiding it, and delete message history. "İlanlarım" cards and the owner area of the listing page get "Sil" with a two-step confirm; drafts without history are deleted, listings with chats/requests/reports/submissions become `DELETED` (hidden from everyone but staff, requests rejected, favorites and photos/files removed, `OWNER_DELETE_LISTING` audit). Blocked during an agreement (cancel or finish first).
- Chat gets "Sohbeti sil" (delete for me): hidden from the member's inbox with history up to that point, unread and notifications reset; reappears with only newer messages when a new message or request arrives. The other member keeps everything.
- Migrations `20261219000100_deletion_enums`, `20261219000200_listing_and_chat_deletion` (additive). Not deployed.

## Owner fix batch 2026-12-17 (branch fix/form-signup-chat-admin)
- Listing form: client + server validation name the failing field (title 3–120, description 10–3000) with a live character counter; `VALIDATION_ERROR` messages now carry the first field error instead of a generic "check the fields".
- Signup / profile: the department is picked from a select of Akdeniz Üniversitesi Mühendislik Fakültesi departments (`Department.isEngineering`, migration `20261218000300_engineering_departments`); the server rejects any other department.
- Staff (MODERATOR/ADMIN) may approve or reject their own listings and topics (ADR-017 amendment 2026-12-17); the admin review screen shows a note instead of blocking.
- Forum attachments (migration `20261218000400_forum_attachments`, `ForumAttachment`): images (JPEG/PNG/WebP, re-encoded to WebP without metadata) and documents (PDF/DOCX/PPTX/XLSX/TXT, magic-byte checked, macros rejected), 10 MB each, at most 5 per topic or reply, private S3 keys under `forum-attachments/`.
  - Topic files follow the topic's review: hidden until the topic is approved; on an approved topic additions/removals go through an EDIT submission (PROPOSED / PROPOSED_DELETE) applied on approval and discarded (with storage cleanup) on rejection. The review screen lists and downloads them.
  - Reply files are live with the reply and hidden with it. Guests may view images of public topics; documents need a signed-in member (401). Served via `GET /api/forum/attachments/:id` (`nosniff`, `private, no-store`, documents as attachment).
- Mobile: `MobileKeyboardGuard` sets `html[data-keyboard-open]` while a text field is focused or the visual viewport shrinks; the bottom tab bar is hidden then (forum, search, forms, chat). The chat thread is sized from `--vv-height` / `--header-height`, so the composer stays above the keyboard; the composer auto-grows and long words wrap.

## Academic sharing redesign (ADR-018, branch feat/kampus360-redesign)
- Owner request (`docs/specs/KAMPUS360_REDESIGN.md`): repositioned Kampüs360 as an academic solidarity platform (*"Sende durmasın, geleceğe ulaşsın."*) for Akdeniz Üniversitesi Mühendislik Fakültesi students and graduates without breaking ADR-017 mandatory moderation.
- Implemented across Waves 1–3:
  - Design system & copy: academic navy (`#061832`) / orange (`#FF9000` with navy text) / turquoise (`#62DCC4`) / white tokens (`src/app/globals.css`, `src/features/ui/tokens.ts`, `docs/DESIGN.md`, automated WCAG AA contrast unit test); existing logo/icon files preserved unchanged; swap/price/sale copy removed from visible UI; 3-slide accessible hero slider, 5 category cards, real approved latest listings (no synthetic cards), header unread counters (`/api/header-status`), and static info/legal pages (`/hakkimizda`, `/nasil-calisir`, `/sss`, `/iletisim`, `/topluluk-kurallari`, `/gizlilik`, `/kullanim-kosullari`, updated 404 & sitemap).
  - Academic categories & digital files (additive migration `20261218000100_academic_categories`): `BOOK/NOTES/EQUIPMENT/DIGITAL/OTHER`, `PHYSICAL/DIGITAL` material types, nullable `condition` for digital items, `ListingFile` model, `rightsConfirmedAt`, server-enforced `priceMode=FREE, priceKurus=0` on new/edited listings (legacy `SWAP`/`FIXED`/`NEGOTIABLE` rows preserved untouched and flagged in admin review), magic-byte/OOXML/macro-rejecting upload pipeline, authenticated rate-limited `GET /api/listings/[id]/files/[fileId]` downloads with ADR-017 approval + EDIT revision flow, additive department and forum starter catalogs.
  - Taleplerim, profile, favorites & settings (additive migration `20261218000200_profile_fields`): `/profil/talepler` + `GET /api/me/offers?direction=incoming|outgoing` (incoming/outgoing tabs, accept/reject/withdraw/cancel, chat links, ADR-017 unavailable masking); optional `studentStatus` (`STUDENT|GRADUATE`), `classYear` (`1..6`), and `bio` (`<= 280`), joined date, completed shares count, full 7-item profile menu, approved-live-only public profiles, unavailable-favorite masking (`Artık yayında değil` + remove), Better Auth `POST /api/auth/change-password` in `/ayarlar` with `revokeOtherSessions`, and confirmed account deletion request.
- Validation (local, Node 24, PostgreSQL 17 containers, Mailpit, MinIO): `pnpm db:generate`, `pnpm db:migrate` (8 migrations), `pnpm typecheck` 0 errors, `pnpm lint` 0 errors/warnings, unit 285/285 (29 files), integration 247/247 (18 files), `pnpm build` OK, Playwright E2E 60/60 (all specs incl. `redesign-wave2.spec.ts` and `redesign-wave3.spec.ts`).
- Open owner decisions (recorded in `docs/decisions/018-academic-sharing-redesign.md`): no antivirus/malware scanning on digital uploads; legal/privacy texts are drafts pending legal review; graduate alternative verification and email notification preferences deferred; legacy `SWAP` listings and pre-ADR-017 grandfathering await owner decision. Not committed or deployed.

## Mandatory moderation (ADR-017, branch feat/moderation-approval)
- Owner request: every new listing and forum topic needs moderator approval; rejected content can be edited and resubmitted; edits of approved content go to review while the live version stays public (owner decision); replies are unmoderated but reportable. Admin panel: pending listings/topics with counters, review with live↔proposed diff, approved/rejected/removed pages, report tabs, audit labels. Users: "Onaya gönder", status tabs in /profil/ilanlarim, status banners, "Forum konularım", MODERATION notifications.
- Validation (local, Node 24, PostgreSQL 17 containers): typecheck, lint, unit 212/212, integration 235/235, build OK, Playwright e2e 52/52 incl. tests/e2e/moderation.spec.ts (guest, two members, admin).
- Open owner decision: legacy non-draft listings are migrated to PENDING; `scripts/grandfather-approve-listings.ts` (dry-run default) is ready but not run. Not deployed.

## Password accounts and profile photos (ADR-016)
- Owner requested a single student-email verification at registration, then password login, forgot-password recovery, signup profile details, profile photos and multiple listing photos.
- Implemented explicit `/kayit`, `/giris`, `/sifremi-unuttum` and purpose-specific `/dogrula` flows. Existing OTP members set their first password without losing data. Registration OTP is denied once a password is set. Recovery revokes sessions. Direct password signup remains closed.
- Optional private, moderated profile photos with animal fallback; photo upload/replace/delete, same-campus authorized reads, staff review/audit and additive migration. Full names remain masked. Listing multi-selection retains six-photo cap and refreshes partial uploads.
- Runtime sender is Hostinger `noreply@kampus360.online`; site is `https://kampus360.online`, old URL redirects. DNS authentication passes, but Microsoft classified a real message as PHISH; inbox delivery remains unresolved.
- Current verification is recorded in `docs/evidence/PASSWORD_FLOW.md`. Earlier check counts below describe earlier commits.


## Kampüs360 (2026-12-13, ADR-013)
- Owner request: renamed to Kampüs360; books have no price (FREE giveaway or SWAP), members "Talip ol" (Offer with amount 0, no counters); two-sided handover (`/api/listings/[id]/delivery`, both confirmations => SOLD "Teslim edildi", manual SOLD removed); masked names ("M**** O****", real name never stored) and animal avatars; photo moderation (PENDING until a moderator approves at `/yonetim/fotograflar`). Student e-mail only was already enforced. Supersedes every price/offer/counteroffer/"satıldı" statement below.
- Validation: typecheck, lint, unit 173/173, integration 201/201, build OK (Node 22, PostgreSQL 16). E2E specs updated but NOT run (need Mailpit + MinIO).

## Guest browsing G1 (2026-12-08, branch feat/guest-browsing)
- Owner decision ADR-012: signed-out visitors browse /kesfet and /ilan/[id] read-only (ACTIVE listings of the default campus, no seller ids or viewer state, per-IP rate limit, noindex). This supersedes every "listings are members-only / visitors see only synthetic examples" line below, which describes the state before G1. Writes and all other member pages are unchanged. Forum guest access is a separate package.

## Guest nav gates (2026-12-08, branch feat/guest-nav-gates)
- Owner request: the navigation must not change for signed-out visitors. Header and mobile bottom nav are identical for everyone (guest variant and `getViewerKind` in the shell removed; root layout static). Member-only pages show an in-page `LoginRequired` card instead of redirecting (`getCampusPageActor`; ADR-012 amendment). Supersedes the "guest nav" and "member pages redirect guests" statements elsewhere.

## Completed
- Stack pinned and installed (pnpm 10.32.1, Node 24, Next 16.5.0, React 19.3.1, Prisma 7.10.1, Better Auth 1.7.29, TS 5.9.3, Tailwind 4.3.5). See ADR-009 and docs/RESEARCH.md.
- Prisma schema + initial migration (partial unique index: one ACCEPTED offer per listing), seed (6 demo textbook listings across MAK/BM/MAT/KIM with idempotent MinIO photo uploads via `src/lib/storage.ts`), db helpers (`lockListing`, `allocateUserEventSequences`).
- Local synthetic demo photos (`public/assets/demo/*.webp`, 1200×900 WebP generated via `scripts/generate-demo-photos.ts`, documented in `docs/evidence/ASSETS.md`), displayed on `/` synthetic landing cards and seeded into MinIO.
- Isolated E2E setup: Playwright runs on `http://127.0.0.1:3100` (`E2E_PORT`, `reuseExistingServer: false`) against dedicated `kampus_e2e` (`E2E_DATABASE_URL`) with `tests/e2e/global-setup.ts` (`prisma migrate deploy`, truncate `kampus_e2e`, seed). Added `scripts/cleanup-dev-e2e-fixtures.ts` (`--dry-run` default) to inspect/clean earlier E2E rows from `kampus`.
- Better Auth Email OTP with university-domain policy, rate limiting (AuthRateBucket), origin (CSRF) checks, safe return paths.
- Listings (draft→publish, photos via S3/MinIO, state RESERVE/SOLD/REOPEN/ARCHIVE with events), search incl. "termo 2" → "Termodinamik II", favorites, moderation/reports, blocks (list/unblock).
- Realtime: conversations, messages (idempotent clientMessageId), offers/counter/accept/reject/withdraw (row lock + transaction + unique index), notifications, per-user UserEvent sequence, SSE `/api/events/stream` (Last-Event-ID replay, heartbeat, DB poll) + `/api/events` polling fallback.
- Pages: /, /kesfet, /ilan/[id], /ilan/yeni, /ilan/[id]/duzenle, /mesajlar, /mesajlar/[id], /bildirimler, /kaydedilenler, /giris, /dogrula, /profil, /profil/[id], /ilanlarim (308 to /profil/ilanlarim), /ayarlar.
- Local infra: compose.yaml (postgres, postgres-test, mailpit, minio).

## December 2026 audit work (branch feat/forum-admin)
- Paket A (schema, contracts, rate limiter, audit, permissions) committed in fb8d3d4. Paket B (forum) and C (admin) routes exist in the tree (see docs/ARCHITECTURE.md); Paket D (this entry): F-03 streaming upload limit, F-04 SSE re-verification, F-05 quotas on write services, F-06 startup warning, F-07 CSP/HSTS/COOP, F-17 server page gate, F-18 metadata/robots/sitemap/manifest/icon, F-19 loading/error states, F-20 deletion request (`/api/me/deletion-request`, settings card), F-21 `/ilanlarim` redirect, F-22 shell (Forum tab, desktop Forum link), F-23 report-form a11y, F-25 icon/robots, F-32 nightly e2e job in CI, temporary bans (`bannedUntil`) enforced, notifications Forum tab.
- Not done by D: F-33 (needs package.json `lint` scope), F-31 (pg deprecation source not investigated), F-12 only documented.

## Validation Paket D (2026-12-06, Node 22.23.5, PostgreSQL 16 on 55443; whole tree incl. other agents' work at that moment)
- `pnpm lint` clean · `pnpm typecheck` 0 errors · `pnpm test` 20 files / 143 tests passed · `pnpm db:migrate` OK · `pnpm test:integration` 7 files / 90 tests passed (incl. tests/integration/rate-limits.test.ts) · `pnpm build` OK in a copy (/var/tmp/ilan-d).
- Playwright (copy, chromium 1243, S3 stub instead of MinIO, no Mailpit): a11y.spec.ts, security.spec.ts "Platform hardening" and responsive.spec.ts "Mobile shell navigation" 18/18 passed (CSP headers, no console/CSP errors on `/`, guest redirects with next=, robots/sitemap/manifest/icon, 413 above 8 MB, 360/390 px nav with Forum + heart + bell, 44px targets, no overflow, notifications Forum tab, deletion request flow). `curl -I` on `next start` shows CSP, HSTS, COOP, X-Frame-Options, nosniff.
- NOT run: the pre-existing e2e specs (demo, realtime, first responsive test, OTP security tests) need Mailpit and MinIO, which are not available here; run `pnpm test:e2e` with `docker compose up` before merging.

## Validation (2026-12-05)
- `pnpm typecheck` 0 errors · `pnpm lint` clean · `pnpm test` 44/44 · `pnpm test:integration` 13/13 · `pnpm build` OK.
- `pnpm test:e2e` 8/8 on port 3100 against isolated `kampus_e2e` (desktop + mobile Definition-of-Done demo, third-account denial, OTP wrong/reused/domain/rate-limit, CSRF, offline reconnect exactly-once, concurrent accept 200/409, responsive 360–1440 no overflow, mobile keyboard chat). Details: docs/evidence/E2E_REPORT.md, screenshots in docs/evidence/screenshots/.

## Known gaps / next tasks
- Upstream skill vendoring still pending (network failure); see docs/RESEARCH.md.
- Backup/restore drill script exists (scripts/backup-restore-drill.sh) but not yet run.
- Two-browser realtime is covered by Playwright contexts; manual check on a physical phone not done.
- Leftover E2E rows from earlier runs still exist in the local dev DB `kampus`; clean them interactively when ready via `pnpm exec tsx scripts/cleanup-dev-e2e-fixtures.ts --apply` after reviewing `--dry-run`.

## Pilot blockers (outside local scope, need user approval)
Official university email-domain verification; real SMTP (SPF/DKIM/DMARC); production storage and backup credentials; privacy/legal review; final brand; production deployment.
