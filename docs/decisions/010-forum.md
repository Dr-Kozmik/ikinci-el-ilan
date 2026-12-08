# ADR-010 — Campus forum as a module of the monolith
Date: 2026-12-06. Status: proposed (owner decisions recorded below). Source: docs/AUDIT-2026-12.md section 4.

## Context
The pilot needs a community and Q&A space next to the listings. The product is campus classifieds, not
e-commerce (ADR-002): the forum is not a sales channel. Only verified campus members may read or write, the same
rule as listings (`requireActor`, tenant `universityId`). The platform already provides a durable event table,
SSE, notifications and reports.

## Options
1. External forum software (Discourse, Flarum): separate login, separate moderation, second data store.
2. Separate sub-application: duplicates auth, deployment and design system.
3. Module inside the existing modular monolith (`src/features/forum`): reuses auth, tenant rules, notifications,
   events, reports and audit.

## Decision
Option 3. Data: `ForumCategory`, `ForumTopic`, `ForumPost`, `ForumTopicFollow` (migration `20261206000100_forum_and_admin`),
campus-scoped with composite FKs. Content is plain text only (no HTML, no auto-linking, no images, no mentions in V1).

Behaviour decided here:
- Read: verified campus members with a profile. HIDDEN/DELETED content renders a placeholder for everyone but moderators.
- Write: topic 5/hour, reply 20/10 min plus 5 s minimum gap, edits 30/hour (`src/lib/rate-limit.ts`, durable buckets).
  Authors may edit for 15 minutes (edited label); later edits answer 409. Authors soft-delete their own content;
  moderators hide with a mandatory reason. Locked topics accept replies only from MODERATOR+.
- **Blocking (owner decision):** content of users the viewer has blocked is hidden from the blocker only. Topics are
  omitted from lists and search; a direct link or a reply shows a "blocked" placeholder (`ForumContentState = 'BLOCKED'`).
  The blocked user's view is unchanged. This differs from listings, where a block only closes messages and offers (audit F-12).
- Search: PostgreSQL `pg_trgm` on `kampus_fold(title|body)` (Turkish letter/case folding in SQL), GIN indexes in the migration.
  Header search stays listing search; forum pages route the box to forum search.
- Notifications: `NotificationType.FORUM` for replies to the topic author and followers (aggregated); moderation
  actions notify the author with a SYSTEM notification. No new SSE event type.
- Reports: `POST /api/reports` accepts `topicId` / `postId` (see ADR-011).
- Out of scope V1: uploads, mentions, reactions, live replies, private messages, reputation, link previews, listing embeds.

## Guest read (ADR-012)
Amendment: signed-out visitors may browse the forum read-only. Home, categories, topic threads and search accept a
`Viewer` (member `Actor` or `GuestViewer`, `src/lib/viewer.ts`). A guest sees the default campus' OPEN/LOCKED topics
and VISIBLE replies, deleted topics that still have replies as "[silindi]", and HIDDEN content only as the neutral
placeholder (never the body, reason or moderator); there is no block filtering. Guest DTOs carry no author ids,
follow state or capabilities (`permissions` all false). GET API routes use `getOptionalViewer()` and charge the
anonymous `RATE_LIMITS.guestRead` bucket per client IP (members are not charged); every non-GET route and
`/forum/yeni` stay member-only (401 / redirect to `/giris?next=`). The UI replaces reply, "Yeni konu", follow,
report, edit and delete controls with one call to action, "Cevap yazmak için giriş yap". Pages stay `noindex`.

## Member-created categories
Amendment (owner decision): categories used to be ADMIN-only, so a forum without categories was unusable. Now every
verified member (an `Actor`: verified e-mail, completed profile, not banned) can add a category as well as open topics.
- Service `createCategory(actor, { name, description? })` (`src/features/forum/service.ts`), `POST /api/forum/categories`
  (origin check, JSON body, 201 with the DTO; GET unchanged and guest-readable). Guests get 401, users without a profile 403.
- Name 2-40 characters (letters, digits, space and `& - '` only; no `http`/`www`/`@`, no control characters), optional
  description up to 140. The **slug is generated server-side** (Turkish fold: ı->i, ş->s, ğ->g, ü->u, ö->o, ç->c, hyphens, max 60),
  never a reserved slug (`konu`, `yeni`, `ara`, `kategori`), a short numeric suffix (`-2`, `-3`) on collision. The client cannot send a slug.
- Abuse controls: 3 creations per user per 24 h (`RATE_LIMITS.forumCategoryCreate`, 429 with `Retry-After`), at most 60 ACTIVE
  categories per campus (409 `CATEGORY_LIMIT_REACHED`; archiving frees a slot), no duplicate by folded name within the campus
  (409 `CATEGORY_EXISTS`, the message names the existing category; archived ones count). Duplicates and a full campus are
  checked before the quota is charged. Creation runs in one transaction under a per-campus advisory lock.
- The new category is appended (`sortOrder` max + 1) and an `AuditLog` row `CREATE_CATEGORY` (target `FORUM_CATEGORY`, `meta {slug, name}`)
  records the creator. `AuditLog.action` is a plain string, so no migration was needed.
- **Who moderates:** `manageCategory` update (rename, description, order), archive and unarchive are MODERATOR+ (reason + `MANAGE_CATEGORY`
  audit as before; `/yonetim/kategoriler` is open to moderators). Creating through the admin form (explicit slug/order) stays ADMIN-only.
  Archiving keeps the category and its topics readable by direct link; only new topics are refused (409 `CATEGORY_ARCHIVED`).
- **Starter categories** (`prisma/forum-starter.ts`, applied by `prisma/bootstrap-campus.ts` on every release and by the demo seed):
  `genel`, `ders-yardimi`, `kampus-yasami`, `kitap-ve-notlar`, `staj-ve-kariyer`, `oneri-ve-geri-bildirim`. Created only when the
  slug (or the same folded name) is missing; existing rows, admin renames and archives are never touched; no accounts are created.
- UI: signed-in members see "Kategori ekle" on `/forum`, an empty forum offers category creation, and `/forum/yeni` has
  "Aradığın kategori yok mu? Yeni kategori ekle" (inline, selects the new category). Guests see neither.

## Consequences
Moderation workload and storage grow with usage; rate limits and reports are the first defence, `pg_trgm` keeps search
usable at pilot scale. The forum prohibits sales, prices and contact details by rule text and reports, not by filtering.
Hidden content stays in the database for audit. Member-made categories add moderation work (rename/archive) and are limited by the caps above. Ownership: Paket A contracts/schema, B forum code, C admin moderation UI.

## Verification
`tests/unit/forum-contracts.test.ts`, `tests/integration/schema-forum.test.ts` (constraints, cascade/restrict, trigram
indexes and Turkish folding); service and e2e tests arrive with Paket B. Member categories: `tests/unit/forum-category.test.ts`,
`tests/integration/forum-categories.test.ts`, `tests/integration/forum-starter.test.ts`, `tests/e2e/forum.spec.ts`.
