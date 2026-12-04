# Project state — 2026-12-05

## Completed
- Stack pinned and installed (pnpm 10.32.1, Node 24, Next 16.5.0, React 19.3.1, Prisma 7.10.1, Better Auth 1.7.29, TS 5.9.3, Tailwind 4.3.5). See ADR-009 and docs/RESEARCH.md.
- Prisma schema + initial migration (partial unique index: one ACCEPTED offer per listing), seed (6 demo textbook listings across MAK/BM/MAT/KIM with idempotent MinIO photo uploads via `src/lib/storage.ts`), db helpers (`lockListing`, `allocateUserEventSequences`).
- Local synthetic demo photos (`public/assets/demo/*.webp`, 1200×900 WebP generated via `scripts/generate-demo-photos.ts`, documented in `docs/evidence/ASSETS.md`), displayed on `/` synthetic landing cards and seeded into MinIO.
- Isolated E2E setup: Playwright runs on `http://127.0.0.1:3100` (`E2E_PORT`, `reuseExistingServer: false`) against dedicated `kampus_e2e` (`E2E_DATABASE_URL`) with `tests/e2e/global-setup.ts` (`prisma migrate deploy`, truncate `kampus_e2e`, seed). Added `scripts/cleanup-dev-e2e-fixtures.ts` (`--dry-run` default) to inspect/clean earlier E2E rows from `kampus`.
- Better Auth Email OTP with university-domain policy, rate limiting (AuthRateBucket), origin (CSRF) checks, safe return paths.
- Listings (draft→publish, photos via S3/MinIO, state RESERVE/SOLD/REOPEN/ARCHIVE with events), search incl. "termo 2" → "Termodinamik II", favorites, moderation/reports, blocks (list/unblock).
- Realtime: conversations, messages (idempotent clientMessageId), offers/counter/accept/reject/withdraw (row lock + transaction + unique index), notifications, per-user UserEvent sequence, SSE `/api/events/stream` (Last-Event-ID replay, heartbeat, DB poll) + `/api/events` polling fallback.
- Pages: /, /kesfet, /ilan/[id], /ilan/yeni, /ilan/[id]/duzenle, /mesajlar, /mesajlar/[id], /bildirimler, /kaydedilenler, /giris, /dogrula, /profil, /profil/[id], /ilanlarim, /ayarlar, /yonetim/raporlar.
- Local infra: compose.yaml (postgres, postgres-test, mailpit, minio).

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
