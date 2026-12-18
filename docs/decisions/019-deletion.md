# ADR-019 — Owner listing deletion and "Sohbeti sil" (delete a conversation for me)

Date: 2026-12-17. Status: accepted (member request relayed by the owner: "ilan nasıl siliyoruz, gizleniyor da silme yok mu" and
"mesaj geçmişini silme var mı, yoksa ekle"). Builds on ADR-011 (audit), ADR-013 (requests, handover) and ADR-017 (moderation).

## Context
`deleteListing` only accepted plain drafts; published listings could only be archived (or hidden by staff). Conversations had
no delete at all. Listings are referenced by conversations (onDelete Restrict), requests (`Offer`), reports and moderation
submissions, all of which other people or staff still need, so a plain row delete is not possible once a listing has history.

## Decision
### Listing deletion
- The owner may delete an own listing in every state (draft, pending, rejected, live, completed, archived, removed by staff),
  through the existing `DELETE /api/listings/[id]` (origin check, `requireActor`, new `listingDelete` quota 20/h). The pure rule
  is `src/features/listings/deletion-policy.ts`.
- **Blocked** while an agreement is in progress: `acceptedOfferId` on an ACTIVE or RESERVED listing → 409 `LISTING_IN_DELIVERY`
  "Teslim süreci devam eden ilan silinemez; önce süreci tamamla ya da iptal et." The domain already has a cancel path
  ("Anlaşmayı iptal et / yeniden aç" = `REOPEN`, or `POST /api/offers/[id]/cancel`), the same rule `ARCHIVE` uses. A SOLD listing
  (handover completed) may be deleted; its accepted request stays as history.
- **Hard delete** when no conversation, request, report or moderation submission references it (in practice: a draft that was
  never submitted). Stored photos/files are discarded after commit, as before.
- **Soft delete** otherwise, in one transaction with the listing row locked: `status = DELETED`, `deletedAt = now`; pending
  requests become REJECTED (the existing owner-rejection transition) with `offer.updated` events and a notification to each
  requester; pending moderation submissions become WITHDRAWN; favorites are deleted; every `ListingImage`/`ListingFile` row is
  deleted and its storage object discarded after commit (no orphaned blobs); one `OWNER_DELETE_LISTING` AuditLog row
  (previous status/moderation status, rejected request ids, counts); `listing.updated` with status DELETED to conversation members.
  Title, description and reports stay so chats show "İlan kaldırıldı · <başlık>" and staff keep the context.
- **Why a `DELETED` status instead of only `deletedAt`:** every public query (kesfet, raw-SQL search, detail, favorites, public
  profile, offers, report targets, conversation start) already whitelists statuses, so a new status is excluded by default
  (fail closed); a nullable column would need a new filter in every one of them. `deletedAt` records the time and a CHECK
  (`Listing_deleted_consistent`) keeps both in step. The previous status lives in the audit row.
- Visibility: owner lookups (`ownedListingWhere`, `lockOwnedListing`) and the member branch of `listingVisibleTo` exclude DELETED,
  so the owner gets 404 like everyone else and the listing leaves "İlanlarım" and its counters. Staff (`listingVisibleTo` for
  MODERATOR/ADMIN) still read it; `/yonetim/ilanlar` can filter "Sahibi sildi" and shows it read-only. Hide/restore and
  "Yayından kaldır" refuse DELETED with 409 `LISTING_DELETED`; approve/reject of a withdrawn submission is already stale (409).
- New messages on a deleted listing's conversation are refused (`LISTING_DELETED`), as for hidden listings; history stays readable.

### Conversation delete for me
- `ConversationMember.clearedAt` (messages created at or before it are hidden for that member) and `hiddenAt` (conversation left
  out of that member's inbox). Two fields because they reset differently: `hiddenAt` is cleared for every member by the next
  message (`sendMessage`) or interest request (`createOffer`), while `clearedAt` keeps hiding the old history afterwards. A
  single field would need a cross-table comparison (`Conversation.updatedAt > clearedAt`) that Prisma cannot express in the inbox
  query and that also fires on unrelated updates.
- `DELETE /api/conversations/[id]` (origin check, member-only 404, `conversationClear` quota 30/h, no body) sets both for the
  caller only, moves their read pointer to the newest message, marks that conversation's unread notifications read
  (`notification.read` events) and emits `conversation.cleared` to the caller's other tabs.
- Reads respect `clearedAt` for that member: inbox list (preview, unread count), detail, message pagination, header unread count
  (`/api/header-status`). Requests created later and open requests (PENDING/ACCEPTED) stay visible, because they carry actions.
- The other member keeps the full history; reports and report-bound moderation read the database directly and are unaffected.
  The UI says so: "Sohbet yalnızca senin için silinir. Karşı taraf kendi kopyasını görmeye devam eder."
- Rows are never physically deleted, even when both members cleared (optional in the request; skipped so reports, requests and
  the listing's history keep a stable target).

## Migrations
`20261219000100_deletion_enums` (adds `ListingStatus.DELETED`; separate because a new enum value cannot be used in the same
transaction) and `20261219000200_listing_and_chat_deletion` (`Listing.deletedAt` + CHECK, `ConversationMember.clearedAt`,
`hiddenAt`, index `(userId, hiddenAt)`). Both are additive; no existing row changes, so `migrate deploy` is safe on production.
Rolling back the code after listings were deleted would show DELETED rows to their owners again (old code does not know the value).

## Consequences
- Photo and file evidence of a reported listing is gone once its owner deletes it; text, reports and audit stay.
- A deleted listing cannot be restored by its owner or staff (no restore path by design).

## Verification
`tests/unit/deletion.test.ts`, `tests/integration/deletion.test.ts` (hard, soft, blocked, API route, conversation clear/reappear,
header unread count), plus the existing suites.
