# E2E & Independent QA Report

Date: 2026-12-05
Branch: `feat/demo-photos-e2e-db`
Base URL: `http://127.0.0.1:3100` (`E2E_PORT=3100`, `BETTER_AUTH_URL=http://127.0.0.1:3100`, `reuseExistingServer: false`)
Database: Dedicated `kampus_e2e` on local PostgreSQL (`127.0.0.1:55432`, migrated/truncated/seeded in `tests/e2e/global-setup.ts`) for E2E; isolated `kampus_test` (`127.0.0.1:55433`) for integration tests
Mail: Local Mailpit (`127.0.0.1:11025` SMTP / `127.0.0.1:18025` HTTP API)
Object Storage: Local MinIO (`127.0.0.1:19000`, private bucket `kampus-local` initialized via `docker compose up -d minio && docker compose run --rm --no-deps minio-init`)
Browser: Playwright Chromium (`@playwright/test@1.65.2`, `chromium_headless_shell-1255`)

## Summary of Checks

| Suite | Command | Result |
| --- | --- | --- |
| Playwright E2E | `set -a; . ./.env; set +a; pnpm test:e2e` | **8 passed, 0 failed, 0 skipped** (2.0m) |
| Unit tests | `pnpm test` | **44 passed** (6 files, 402ms) |
| Integration tests | `set -a; . ./.env; set +a; pnpm test:integration` | **13 passed** (2 files, 3.45s) |
| Production build | `pnpm build` | **OK** (24 static/dynamic routes) |
| TypeScript | `pnpm typecheck` | **0 errors** |
| ESLint | `pnpm lint` | **0 errors, 0 warnings** (`--max-warnings=0`) |

## Exact Playwright E2E Results

```text
Running 8 tests using 1 worker

  ✓  1 [desktop] › tests/e2e/demo.spec.ts:8:3 › Definition of Done end-to-end marketplace flow › A publishes Termodinamik II, B negotiates live, A reserves & sells, C is denied private resources (18.5s)
  ✓  2 [desktop] › tests/e2e/realtime.spec.ts:46:3 › Realtime resilience and concurrency invariants › offline/online reconnect delivers retried and live messages exactly once; concurrent accept yields one 200 and one 409 conflict (5.7s)
  ✓  3 [desktop] › tests/e2e/responsive.spec.ts:41:3 › Responsive visual capture and layout invariants › captures key screens across 360/390/768/1024/1440 with zero horizontal overflow and usable mobile keyboard chat (1.0m)
  ✓  4 [desktop] › tests/e2e/security.spec.ts:8:3 › Security and auth policy checks › rejects non-university email domains in UI and API (464ms)
  ✓  5 [desktop] › tests/e2e/security.spec.ts:25:3 › Security and auth policy checks › rejects wrong OTP code, accepts valid code once, and rejects reused code (1.9s)
  ✓  6 [desktop] › tests/e2e/security.spec.ts:70:3 › Security and auth policy checks › enforces rate limit (429 and UI alert) on repeated OTP requests (442ms)
  ✓  7 [desktop] › tests/e2e/security.spec.ts:100:3 › Security and auth policy checks › blocks POST APIs with wrong or missing Origin header (CSRF 403) (1.3s)
  ✓  8 [mobile]  › tests/e2e/demo.spec.ts:8:3 › Definition of Done end-to-end marketplace flow › A publishes Termodinamik II, B negotiates live, A reserves & sells, C is denied private resources (17.2s)

  8 passed (2.0m)
```

## Scenario Coverage

1. **Real Email OTP Auth (`tests/e2e/helpers/auth.ts`, `tests/e2e/helpers/mailpit.ts`)**:
   - Every user signs in through `/giris` using a synthetic `@ogr.akdeniz.edu.tr` address, retrieves the 6-digit OTP from Mailpit HTTP API (`/api/v1/messages` + `/api/v1/message/{id}`), verifies on `/dogrula`, and completes onboarding on `/profil/olustur`.
2. **Definition of Done (`tests/e2e/demo.spec.ts` — desktop 1440×900 & mobile 390×844 `isMobile: true`)**:
   - Context A creates a listing (`Termodinamik II`, 500 TL, uploads a synthetic PNG processed to WebP in private MinIO bucket) and publishes it.
   - Context B searches `termo 2` on `/kesfet`, finds A's listing via course alias matching, opens `/ilan/[id]`, starts a conversation, and offers 400 TL.
   - Context A sees the 400 TL offer live over SSE without reloading and counters 450 TL.
   - Context B receives the counteroffer notification in `/bildirimler`, clicks it, lands in `/mesajlar/[id]`, and accepts 450 TL; A sees acceptance live without reloading.
   - Contexts A and B exchange bidirectional chat messages live without reloading.
   - Context A reserves the listing (`Ayrıldı`) and marks it sold (`Satıldı`).
   - Context C (third account) is denied (`403`/`404` and error UI, zero data leak) on: A–B conversation page, `GET /api/conversations/[id]`, `GET/POST /api/conversations/[id]/messages`, `POST /api/conversations/[id]/offers`, `POST /api/offers/[id]/accept`, A's notifications (`GET /api/notifications` exclusion + `POST /api/notifications/[id]/read` 404), `/ilan/[id]/duzenle` page + `PATCH /api/listings/[id]`, and the sold listing's private image URL (`/api/images/[id]` returns `404` for C while returning `200` for A and B).
3. **Security & Auth (`tests/e2e/security.spec.ts`)**:
   - Non-university email (`ogrenci@gmail.com`) rejected in UI and API (`400 INVALID_INPUT`).
   - Wrong 6-digit OTP rejected (`Kod geçersiz ya da süresi dolmuş`), valid OTP succeeds once, reusing the redeemed OTP is rejected (`400 CODE_INVALID`).
   - Immediate repeated OTP send for the same address triggers HTTP `429` and renders the Turkish rate-limit alert.
   - Cross-origin (`https://evil.example`, `https://attacker.invalid`) and missing-`Origin` POST requests to both public auth and authenticated listing APIs return `403 INVALID_ORIGIN`.
4. **Realtime Resilience & Concurrency (`tests/e2e/realtime.spec.ts`)**:
   - `context.setOffline(true)` transitions chat to `Çevrimdışı`; sending a message fails cleanly with `Tekrar dene`. Restoring connectivity (`context.setOffline(false)`), retrying the failed message (same `clientMessageId`), and sending a new message while reconnecting delivers each message **exactly once** in both UIs and in canonical database state (`/api/conversations/[id]/messages`).
   - Concurrent `Kabul et` clicks on the same pending offer from two browser pages return one `200` (`Anlaşma sağlandı.`) and one `409` with the Turkish conflict alert (`Bu ilan için zaten kabul edilmiş bir teklif var.` / `Bu teklif zaten kabul edildi.`).
5. **Responsive & Mobile Keyboard (`tests/e2e/responsive.spec.ts`)**:
   - Verified `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow) across all 11 screens at widths `360`, `390`, `768`, `1024`, and `1440`.
   - At `390×450` (simulated virtual keyboard on `/mesajlar/[id]`), verified `#campus-chat-input` is visible, fully inside the `390×450` viewport bounds, and unobstructed at its center (`document.elementFromPoint` hits `#campus-chat-input`).

## Bugs Found and Fixed

### 1. New-draft image upload silently discarded selected files (`src/features/client/listing-editor.tsx`)
- **Severity**: High (broken core listing creation flow when starting with a photo on `/ilan/yeni`).
- **Root cause**: In `ListingEditor`, the file input `onChange` handler ran `void upload(e.target.files); e.target.value = '';`. When no draft existed yet, `upload()` suspended at `await ensureDraft()`. Setting `e.target.value = ''` synchronously cleared the live DOM `FileList` before `ensureDraft()` resolved, so `Array.from(files)` was empty `[]` — zero files were uploaded to `/api/listings/[id]/images`, yet the UI still displayed `"Fotoğraflar taslağa kaydedildi."`.
- **Fix**: Snapshot `Array.from(e.target.files ?? [])` into an array before resetting `e.target.value = ''`, and pass `File[]` to `upload(files: File[])`.
- **Verification**: Verified in both desktop and mobile runs of `tests/e2e/demo.spec.ts` — synthetic PNG uploads to MinIO, renders as `<img src="/api/images/...">`, returns `200` for seller A and accepted buyer B after sale, and returns `404` for outsider C.

## Non-Blocking Observations / Notes

- **Playwright Chromium binary version**: `@playwright/test@1.65.2` requires `chromium_headless_shell-1255` (the environment initially only cached revision `1248`); ran `pnpm exec playwright install chromium` to install revision `1255`.
- **`next start` with `output: 'standalone'`**: Running `pnpm start` logs a Next.js advisory warning (`"next start" does not work with "output: standalone" configuration`) though it serves the local build cleanly for E2E. Consider switching `webServer` or a dedicated local preview script to `.next/standalone/server.js` (with `.next/static` copied) if you want zero startup warnings.
- **`pg` DeprecationWarning in server logs**: `Calling client.query() when the client is already executing a query is deprecated` appears under concurrent Prisma queries (worth reviewing in a follow-up DB/adapter upgrade).
- **Shared-IP OTP rate limit in local dev**: Without `AUTH_TRUSTED_IP_HEADER`, all local requests share the `'shared'` IP bucket (30 `send` requests / 10 min). Because `tests/e2e/global-setup.ts` truncates `AuthRateBucket` in `kampus_e2e` before each run, back-to-back E2E runs start with a clean bucket without affecting `kampus`.

## Skipped Checks

- **None.** MinIO was successfully built, started, and initialized (`kampus-local` private bucket), so all image upload and private sold-image authorization checks ran end-to-end.

## Captured Screenshots (56 files)

All screenshots are stored under `docs/evidence/screenshots/<width>/<name>.png`:

- **Widths**: `360` (360×800), `390` (390×844), `768` (768×1024), `1024` (1024×768), `1440` (1440×900)
- **Screens per width (11 × 5 = 55)**:
  - `home.png` (`/`)
  - `giris.png` (`/giris`)
  - `kesfet.png` (`/kesfet`)
  - `ilan-detay.png` (`/ilan/[id]`)
  - `ilan-yeni.png` (`/ilan/yeni`)
  - `mesajlar.png` (`/mesajlar`)
  - `mesajlar-detay.png` (`/mesajlar/[id]`)
  - `bildirimler.png` (`/bildirimler`)
  - `profil.png` (`/profil`)
  - `ilanlarim.png` (`/ilanlarim`)
  - `ayarlar.png` (`/ayarlar`)
- **Simulated virtual keyboard chat (1)**:
  - `docs/evidence/screenshots/390/mesajlar-detay-keyboard.png` (`/mesajlar/[id]` at `390×450` with focused composer)
