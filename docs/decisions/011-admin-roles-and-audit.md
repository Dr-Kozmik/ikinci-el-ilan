# ADR-011 — Admin role, audit log and generalized reports
Date: 2026-12-06. Status: proposed. Source: docs/AUDIT-2026-12.md findings F-01, F-02, F-08, F-09, F-20 and section 3.

## Context
Only `USER` and `MODERATOR` existed, with no way to grant either on a real deployment except the demo seed, which the
Coolify migrate service ran on every release (F-01: demo moderator and four demo accounts on the real school domain).
Reports could only point at a listing or a whole conversation, could be duplicated without limit, and moderation
actions were stored only when attached to a report.

## Decision
1. **Roles.** `UserRole` gains `ADMIN` (`USER < MODERATOR < ADMIN`; ADMIN is a superset). Helpers live in
   `src/lib/permissions.ts` (`isModerator`, `isAdmin`, `assertModerator`, `assertAdmin`, `requireModerator`, `requireAdmin`);
   feature code never compares `actor.role` with literals. Matrix (audit section 3.3): MODERATOR processes reports, hides/restores
   content, locks/pins topics, renames and archives forum categories (any verified member may create one, ADR-010), reviews a
   reported conversation with a reason, bans for at most 7 days; ADMIN additionally bans permanently, manages roles, and sees
   full statistics and audit export. Nobody changes their own role,
   bans themselves or acts on an equal/higher role; the last ADMIN cannot be demoted. Every action is scoped by `universityId`.
2. **First administrator.** Created only by an operator with `scripts/promote-admin.ts --email ... --apply` (dry run by default,
   writes an AuditLog row with `actorId = null`). Roles are never settable through profile input.
3. **Demo data.** `prisma/seed.ts` refuses unless the database host is loopback, or `ALLOW_DEMO_SEED=1` is set; it always refuses
   with `NODE_ENV=production`. Host names such as `postgres` are not a signal. The Coolify migrate service runs migrations and
   `prisma/bootstrap-campus.ts` (campus row, domain, course catalogue; no accounts) and never the demo seed.
4. **Audit log.** New append-only `AuditLog` (`writeAudit(tx, ...)` in `src/lib/audit.ts`), written in the same transaction as the
   action. A database trigger rejects UPDATE/DELETE; there is no update/delete API. `ModerationAction` stays for report-bound
   actions and its `reportId` becomes optional.
5. **Reports.** `Report` gets `topicId`, `postId`, `targetUserId`, `assigneeId` next to `listingId`/`conversationId`; a CHECK enforces
   exactly one target; status gains `IN_REVIEW`; a partial unique index per target type allows one active (OPEN/IN_REVIEW) report per
   reporter and target. Legacy duplicate OPEN reports are set to DISMISSED by the migration (rows kept). Status machine:
   OPEN -> IN_REVIEW/RESOLVED/DISMISSED, IN_REVIEW -> OPEN/RESOLVED/DISMISSED, terminal states never reopen (`moderation/contracts.ts`).
6. **Bans.** `User.bannedUntil` and `bannedReason` supplement `banned`; temporary bans must be lifted lazily by the service that reads them.
7. **Account deletion requests (F-20).** `AccountDeletionRequest` (OPEN/DONE/REJECTED, one OPEN per user) feeds an admin queue; members
   create it from settings. Processing the deletion itself stays a manual, audited operator task.

## Consequences
Existing code that compares `role === 'MODERATOR'` (the current report service) locks ADMIN out until Paket C moves it to the helpers.
Production databases that already ran the old seed contain demo accounts (see PROJECT_STATE); they must be reviewed and removed or
demoted by an operator, which this ADR does not do automatically. New tables are additive; the migration is applied with `migrate deploy`.

## Verification
`tests/unit/permissions.test.ts`, `tests/unit/audit.test.ts`, `tests/unit/moderation-contracts.test.ts`, `tests/unit/admin-contracts.test.ts`,
`tests/integration/schema-forum.test.ts` (report CHECK and uniqueness, audit immutability, deletion-request uniqueness), seed guard check.
