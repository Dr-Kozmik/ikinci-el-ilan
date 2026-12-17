-- Owner deletion (ADR-019), part 2. Additive only: no existing row changes.

-- Listing soft delete: status DELETED is the fail-closed gate (public queries whitelist statuses),
-- deletedAt records when the owner deleted it.
ALTER TABLE "Listing" ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_deleted_consistent"
  CHECK (("status" = 'DELETED') = ("deletedAt" IS NOT NULL));

-- "Sohbeti sil" (delete for me): clearedAt hides messages up to that point for this member only,
-- hiddenAt hides the conversation from this member's inbox until a new message or request arrives.
ALTER TABLE "ConversationMember" ADD COLUMN "clearedAt" TIMESTAMP(3);
ALTER TABLE "ConversationMember" ADD COLUMN "hiddenAt" TIMESTAMP(3);

CREATE INDEX "ConversationMember_userId_hiddenAt_idx" ON "ConversationMember"("userId", "hiddenAt");
