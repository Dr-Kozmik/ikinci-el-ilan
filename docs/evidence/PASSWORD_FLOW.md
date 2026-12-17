# Password account and photo checks — 2026-12-17

Executed on the local workstation with Node 24.22.0, pnpm 10.32.1 and an isolated PostgreSQL 17 container. Test mail used local Mailpit; image browser tests used a private local MinIO bucket. No production users or school inboxes were used by these automated tests.

- `pnpm typecheck`, `pnpm lint`: passed.
- `pnpm test`: 25 files, 183 tests passed.
- `INTEGRATION_DATABASE_URL=.../kampus_test pnpm test:integration`: 14 files, 214 tests passed, including password login/setup/recovery, old-session revocation, legacy OTP account upgrade, concurrent password setup, bans and private profile-photo authorization/moderation.
- `pnpm build`: passed, including subsequent production builds run by Playwright.
- Playwright `password-flow.spec.ts --project desktop`: 1 passed. Browser registration, masked profile and password setup, real MinIO profile upload, two listing photos in one selection, logout/login without any new mail, recovery and login with the replacement password. The real 60-second email resend cooldown was respected.
- Playwright `security.spec.ts --project desktop`: 21 passed (domain restriction, invalid/reused OTP, throttling, CSRF, guest gates, security headers, oversized streamed uploads).
- Profile screenshots and DOM overflow checks at 360/390/768/1440 pixels: no horizontal overflow. Local artifacts: `artifacts/password-flow/profile-{width}.png` and `listing-multiple-1440.png`; 360px screenshot visually inspected. Screenshots are test fixtures and are not committed.
- Fresh migration on the dedicated E2E database passed. Upgrade from the four previous migrations preserved an existing masked profile, avatar and verified timestamp; new photo fields were empty.
- A current production `pg_dump` was downloaded to the owner's private maintenance directory, fully restored with `pg_restore --exit-on-error` into `kampus_release_restore_test`, and upgraded with `prisma migrate deploy` before production rollout.

During verification, the old listing-photo authorization test incorrectly depended on MinIO being absent. Its storage read is now stubbed so authorization assertions remain meaningful with or without local storage. The final full suite passed. Profile-photo test cleanup retains append-only audit actors instead of attempting to violate their foreign keys.

Limits: the complete legacy browser suite was not run. Inbox placement in university Outlook remains unresolved; Microsoft authenticated a Hostinger message successfully but classified it as PHISH. Password login removes routine email dependence; registration and recovery still require delivered email. Native file-picker text follows the browser's language.
