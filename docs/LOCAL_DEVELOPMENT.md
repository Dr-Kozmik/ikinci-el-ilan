# Local development

Use Node **24.22.0**, pnpm **10.32.1**, Docker Engine and the Docker Compose plugin. Confirm the Node and pnpm versions before installing dependencies.

```bash
node --version
pnpm --version
cp --no-clobber .env.example .env
chmod 600 .env
docker compose up -d --wait postgres postgres-test mailpit minio
docker compose run --rm --no-deps minio-init
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm db:seed` loads synthetic demo accounts (including a demo moderator and a demo administrator, `demo.yonetici@ogr.akdeniz.edu.tr`), demo listings and forum categories. It only runs against a loopback database (`localhost`, `127.0.0.1`, `[::1]`). Any other host (for example the Compose-internal name `postgres`) needs the explicit opt-in `ALLOW_DEMO_SEED=1`, and `NODE_ENV=production` is always refused. Never set the opt-in on a real deployment.

Open [http://localhost:3000](http://localhost:3000). Use the same hostname for browser tests and `BETTER_AUTH_URL` so the request origin matches. The sample credentials and the sample auth secret are for local development. To use a unique local auth secret, replace `BETTER_AUTH_SECRET` in your ignored `.env` with the output of `openssl rand -hex 32`.

| Service | Loopback address | Data |
| --- | --- | --- |
| App | `localhost:3000` | Host via `pnpm dev` or optional Compose profile |
| PostgreSQL | `127.0.0.1:55432` | `kampus` (dev) and `kampus_e2e` (isolated E2E), persisted in `postgres-data` |
| Integration PostgreSQL | `127.0.0.1:55433` | `kampus_test`, separate cluster with temporary data |
| Mailpit SMTP | `127.0.0.1:11025` | Local mail capture |
| Mailpit UI | `127.0.0.1:18025` | Messages persisted in `mailpit-data` |
| MinIO API | `127.0.0.1:19000` | Private `kampus-local` bucket, persisted in `minio-data` |
| MinIO console | `127.0.0.1:19001` | Use the local sample S3 credentials |

Compose publishes ports to IPv4 loopback. Inside the Compose network use `postgres:5432`, `mailpit:1025` and `http://minio:9000`. The bucket initializer can run again after startup. It checks that the bucket has no bucket policy. Keep object access behind application authorization. Open Mailpit to retrieve a local OTP. The console and inbox are intended for synthetic test data.

When changing the local PostgreSQL password, update the matching hostname URL and its Compose password variable together. URL-encode passwords in connection strings. PostgreSQL reads its initialization password when the volume is first created. An existing database keeps its configured password until an administrator rotates it in PostgreSQL.

## Integration tests

Migrate the dedicated test database before running the suite. Restarting or recreating `postgres-test` clears its temporary data, so rerun migrations after a restart.

```bash
docker compose up -d --wait postgres-test
INTEGRATION_DATABASE_URL=postgresql://kampus_test:local-kampus-test-only@127.0.0.1:55433/kampus_test
DATABASE_URL="$INTEGRATION_DATABASE_URL" pnpm db:migrate
INTEGRATION_DATABASE_URL="$INTEGRATION_DATABASE_URL" pnpm test:integration
```

Use the separate test URL for tests that mutate data. The development database keeps local fixtures across container restarts.

## E2E tests (isolated `kampus_e2e` database)

Playwright runs against its own Next.js server on `http://127.0.0.1:3100` (configurable via `E2E_PORT`, `reuseExistingServer: false`) backed by the dedicated `kampus_e2e` database (`E2E_DATABASE_URL`), so E2E runs never collide with a dev server on port 3000 or pollute `kampus`.

Create the `kampus_e2e` database once on the local PostgreSQL container if it does not exist yet:

```bash
docker compose exec -T postgres psql -U kampus -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'kampus_e2e'" | grep -q 1 \
  || docker compose exec -T postgres psql -U kampus -d postgres -c "CREATE DATABASE kampus_e2e OWNER kampus;"
```

Set `E2E_DATABASE_URL` in `.env` (see `.env.example`), load `.env`, and run the suite:

```bash
set -a; . ./.env; set +a
pnpm test:e2e
```

Playwright's `tests/e2e/global-setup.ts` verifies that `E2E_DATABASE_URL` targets a local `*_e2e` database, runs `prisma migrate deploy`, truncates application tables in `kampus_e2e` only, and runs `pnpm db:seed` (uploading synthetic demo textbook photos from `public/assets/demo/` to MinIO idempotently).

### Cleaning leftover E2E rows from the dev database (`kampus`)

If earlier E2E runs wrote synthetic `qa-*@ogr.akdeniz.edu.tr` accounts and listings into `kampus`, inspect them first with the dry-run cleanup script (dry-run is the default and modifies nothing):

```bash
set -a; . ./.env; set +a
pnpm exec tsx scripts/cleanup-dev-e2e-fixtures.ts --dry-run
```

Only after reviewing the matched counts, pass `--apply` to delete those E2E-only rows from the local dev database:

```bash
pnpm exec tsx scripts/cleanup-dev-e2e-fixtures.ts --apply
```

## Containerized web

Apply migrations first with the host command above. Stop the host dev server to free port 3000, then start the standalone Next.js build.

```bash
docker compose --profile web up -d --build --wait web
curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:3000/api/ready
```

`/api/health` checks liveness. `/api/ready` also checks the database. Use `docker compose --profile web stop` to stop containers and retain named volumes.

## Local backup and restore drill

```bash
./scripts/backup-restore-drill.sh --disposable
```

The script starts a fresh network-disabled PostgreSQL container with temporary storage. It creates two databases, writes synthetic rows, dumps the first database, restores into the second, and compares the rows and primary key. The container and its temporary archive are removed when it exits. The script accepts only the `--disposable` flag and takes its PostgreSQL image from Compose.

## First administrator and campus bootstrap (production)

Releases never seed demo data. The Coolify `migrate` service runs `pnpm db:migrate` and `pnpm exec tsx prisma/bootstrap-campus.ts` (idempotent: campus row, allowed e-mail domain, department/course catalogue, no accounts). It also creates the six starter forum categories (`genel`, `ders-yardimi`, `kampus-yasami`, `kitap-ve-notlar`, `staj-ve-kariyer`, `oneri-ve-geri-bildirim`) so the forum is never empty: only the ones whose slug (or same name) is missing, existing categories, admin renames and archives are never changed. Verified members add further categories themselves (3 per 24 h, 60 active per campus); moderators rename or archive them in `/yonetim/kategoriler`. Create the first administrator once, after that person has signed in with the e-mail OTP and completed the profile:

```bash
# dry run (default) prints the change; --apply performs it and writes an AuditLog row
pnpm exec tsx --conditions=react-server scripts/promote-admin.ts --email name@ogr.akdeniz.edu.tr
pnpm exec tsx --conditions=react-server scripts/promote-admin.ts --email name@ogr.akdeniz.edu.tr --apply
```

Run it with the release job's `DATABASE_URL` (for example in the `app-build` image). The role applies on the next request. Further moderators and administrators are managed in the admin panel by an administrator.

**Check existing deployments.** Earlier Coolify releases ran `pnpm db:seed` on every deploy, so a deployed database can already contain the demo accounts (`demo.admin@`, `demo.ayse@`, `demo.mehmet@`, `demo.zeynep@`, `demo.can@ogr.akdeniz.edu.tr`, one of them MODERATOR) and demo listings. Review them with SQL (`SELECT email, role FROM "User" WHERE email LIKE 'demo.%'`) and remove or demote them deliberately; no script does this automatically.

## Client IP for OTP rate limits (`AUTH_TRUSTED_IP_HEADER`)

OTP send/verify limits are counted per client IP. Without a trusted address header every client falls into one shared bucket, so one abusive client can exhaust the quota for the whole campus. Set `AUTH_TRUSTED_IP_HEADER` to the name of a header that your reverse proxy sets to the single client IP **and overwrites** if the client sent it (for example `x-real-ip`; do not point it at an appended list such as `x-forwarded-for` unless the proxy rewrites it to one address). Leave it empty for local development. Confirm in the proxy configuration that a client-supplied value is replaced, not forwarded. The app accepts only a syntactically valid IP and otherwise uses the shared bucket.

## PostgreSQL extensions

The forum migration runs `CREATE EXTENSION IF NOT EXISTS pg_trgm`. `pg_trgm` is a trusted extension (PostgreSQL 13 and later), so the database owner can create it; the `postgres:17` images used here ship it. If your managed provider restricts extensions, enable `pg_trgm` once with an administrator account before running `pnpm db:migrate`.

## Production configuration

The Coolify compose file requires all six SMTP variables and does not fall back to Mailpit.
For the Kampüs360 deployment set `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=465`,
`SMTP_SECURE=true`, `SMTP_FROM=Kampüs360 <360@koraycalap.com>` and
`SMTP_USER=resend`. Set `SMTP_PASS` to a Resend sending-access API key and store it
only in Coolify's secret environment variables, with runtime enabled and buildtime
disabled. Do not deploy the full-access setup key or personal mailbox credentials.
Verify the domain and provider-issued DKIM/return-path DNS records before switching.
Keep the root MX record pointing to the existing Stalwart inbox server; Resend is
configured for sending only. Open and click tracking are disabled for login codes.
Local `compose.yaml` continues to capture synthetic mail in Mailpit.
Only the existing exact campus-domain allowlist can request login codes. Confirm a
real student inbox receives a code before declaring external delivery verified.

Build the Dockerfile `web` target with the checked-in lockfile. Inject configuration at runtime through the deploy platform or secret manager. Use the `app-build` target for a one-off migration job with the release's schema and `pnpm db:migrate`. Supply that job's database connection through the secret manager. Release web traffic after the migration succeeds and `/api/ready` returns success.

| Config | Production value |
| --- | --- |
| `DATABASE_URL` | Private PostgreSQL endpoint with TLS according to the provider's CA policy and a dedicated application account. Use elevated migration rights only in the release job. |
| `BETTER_AUTH_URL` | Exact public HTTPS origin |
| `BETTER_AUTH_SECRET` | Unique high-entropy secret, managed outside the image and Git |
| `AUTH_TRUSTED_IP_HEADER` | Header your proxy overwrites with the single client IP (see above); empty means one shared OTP bucket |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASS` | Approved SMTP relay, verified sender and service credentials |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Maintained HTTPS S3-compatible endpoint, private bucket and credentials scoped to required object actions |

Expose the app through an HTTPS reverse proxy. Keep database and object storage administration on the private network. Local Mailpit and the local MinIO Community image are for development. Confirm the relay's TLS and SPF, DKIM, DMARC, and school inbox delivery before pilot. Preserve the public host and HTTPS scheme at the proxy. Disable proxy buffering for `/api/events`, forward `Last-Event-ID`, and set an upstream read timeout longer than the SSE heartbeat interval. Verify events arrive promptly and reconnect using a saved event ID through the actual proxy before exposing the pilot. Keep logs free of raw OTPs, credentials and personal data.

Keep encrypted off-host backups on a defined retention schedule. Test recovery into an isolated restore environment and verify the restored database and access to its referenced private objects before relying on those backups.


Production since 2026-12-17: `BETTER_AUTH_URL=https://kampus360.online`, `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=noreply@kampus360.online`, `SMTP_FROM=Kampüs360 <noreply@kampus360.online>`. Keep `SMTP_PASS` as a runtime secret. These settings supersede the earlier Resend example. Registration is at `/kayit`; normal password login at `/giris`; recovery at `/sifremi-unuttum`. Run `prisma migrate deploy` before starting the new image.
