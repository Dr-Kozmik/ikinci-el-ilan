# ADR-017 — Mandatory moderator approval for listings and forum topics

Date: 2026-12-17. Status: accepted, requested by the owner (`docs/requirements/2026-12-17-moderation-addendum.md`). Spec: `docs/specs/MODERATION_APPROVAL.md`.

## Decision
Moderation state is a separate dimension (`ContentModerationStatus`: DRAFT, PENDING, APPROVED, REJECTED, REMOVED) next to the existing listing availability (`ListingStatus`) and topic status. Content is public only when APPROVED and in a public availability state; the rule lives in `src/features/listings/access.ts` and `src/features/forum/access.ts` and is applied to lists, raw-SQL search, detail, images, favorites, offers, conversations, profiles and forum search. Non-owners get 404 for unapproved content.

Every submission is a `ModerationSubmission` row (INITIAL or EDIT, revision, snapshot, decision, reason, decider). One PENDING submission per target (partial unique index). Approve/reject take `expectedRevision`; stale or repeated decisions return 409 and leave one audit entry. Rejection needs a user-facing reason (10–500 chars). `publishedAt` is written by the server on first approval only. Only MODERATOR/ADMIN can decide; RESTORE is ADMIN-only and returns content to PENDING.

Owner decision: editing approved content keeps the live version public. Significant edits (title, description, category, course, condition, images; forum title or a large body change) become an EDIT submission; proposed images are stored with `revisionState` PROPOSED and readable only by the owner and staff. Approval applies the edit without changing `publishedAt`; rejection keeps the live version and discards proposed images. The owner is notified at submission, approval, rejection, removal and when an edit awaits review.

Forum replies are published without pre-approval and stay subject to reports and removal.

## Migration
Additive migration `20261217000200_mandatory_moderation`. Existing non-draft listings become PENDING with a submission, because the owner has not decided which legacy listings count as approved. `scripts/grandfather-approve-listings.ts` (dry-run by default) can bulk-approve them after an owner decision; it has not been run. Existing OPEN/LOCKED forum topics become APPROVED, HIDDEN/DELETED become REMOVED.

## Limits
Forum topics have no attachments yet; if added, they must follow the same EDIT rule. Branding and logo are unchanged by this ADR.

## Amendment 2026-12-17
Owner decision: MODERATOR and ADMIN may approve or reject their own listings and forum topics. The decision is still audited with the staff member as actor; regular members still cannot reach decision endpoints.
