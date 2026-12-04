# Project state — 2026-12-05

## Completed
- Stack pinned and installed (pnpm 10.32.1, Node 24, Next 16.5.0, React 19.3.1, Prisma 7.10.1, Better Auth 1.7.29, TS 5.9.3, Tailwind 4.3.5). See ADR-009 and docs/RESEARCH.md.
- Prisma schema + initial migration (partial unique index: one ACCEPTED offer per listing), seed, db helpers (`lockListing`, `allocateUserEventSequences`).
- Better Auth Email OTP with university-domain policy, rate limiting (AuthRateBucket), origin (CSRF) checks, safe return paths.
- Listings (draft→publish, photos via S3/MinIO, state RESERVE/SOLD/REOPEN/ARCHIVE with events), search incl. "termo 2" → "Termodinamik II", favorites, moderation/reports, blocks (list/unblock).
- Realtime: conversations, messages (idempotent clientMessageId), offers/counter/accept/reject/withdraw (row lock + transaction + unique index), notifications, per-user UserEvent sequence, SSE `/api/events/stream` (Last-Event-ID replay, heartbeat, DB poll) + `/api/events` polling fallback.
- Pages: /, /kesfet, /ilan/[id], /ilan/yeni, /ilan/[id]/duzenle, /mesajlar, /mesajlar/[id], /bildirimler, /kaydedilenler, /giris, /dogrula, /profil, /profil/[id], /ilanlarim, /ayarlar, /yonetim/raporlar.
- Local infra: compose.yaml (postgres, postgres-test, mailpit, minio).

## Validation (2026-12-05, run by lead)
- `pnpm typecheck` 0 errors · `pnpm lint` clean · `pnpm test` 44/44 · `pnpm test:integration` 13/13 · `pnpm build` OK.
- `pnpm test:e2e` 8/8 (desktop + mobile Definition-of-Done demo, third-account denial, OTP wrong/reused/domain/rate-limit, CSRF, offline reconnect exactly-once, concurrent accept 200/409, responsive 360–1440 no overflow, mobile keyboard chat). Details: docs/evidence/E2E_REPORT.md, screenshots in docs/evidence/screenshots/.

## Known gaps / next tasks
- No real product photos in seed/demo data: cards show placeholder book icon. Add licensed synthetic photos (public/assets/demo + docs/evidence/ASSETS.md).
- E2E runs write listings into the dev DB (duplicates "Termodinamik II — Responsive Örnek"). Isolate E2E on its own database or clean up fixtures.
- Upstream skill vendoring still pending (network failure); see docs/RESEARCH.md.
- Backup/restore drill script exists (scripts/backup-restore-drill.sh) but not yet run.
- Two-browser realtime is covered by Playwright contexts; manual check on a physical phone not done.

## Pilot blockers (outside local scope, need user approval)
Official university email-domain verification; real SMTP (SPF/DKIM/DMARC); production storage and backup credentials; privacy/legal review; final brand; production deployment.
