-- Forum attachments for topics and replies (images + macro-free documents, max 10 MB each).
-- Additive only: reuses ListingFileKind and ListingImageRevisionState enums.

CREATE TABLE "ForumAttachment" (
  "id" TEXT NOT NULL,
  "topicId" TEXT,
  "postId" TEXT,
  "storageKey" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "kind" "ListingFileKind" NOT NULL,
  "revisionState" "ListingImageRevisionState" NOT NULL DEFAULT 'LIVE',
  "pendingSubmissionId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ForumAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ForumAttachment_storageKey_key" ON "ForumAttachment"("storageKey");
CREATE INDEX "ForumAttachment_topicId_createdAt_id_idx" ON "ForumAttachment"("topicId", "createdAt", "id");
CREATE INDEX "ForumAttachment_postId_createdAt_id_idx" ON "ForumAttachment"("postId", "createdAt", "id");
CREATE INDEX "ForumAttachment_pendingSubmissionId_idx" ON "ForumAttachment"("pendingSubmissionId");

ALTER TABLE "ForumAttachment" ADD CONSTRAINT "ForumAttachment_topicId_fkey"
  FOREIGN KEY ("topicId") REFERENCES "ForumTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ForumAttachment" ADD CONSTRAINT "ForumAttachment_postId_fkey"
  FOREIGN KEY ("postId") REFERENCES "ForumPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ForumAttachment" ADD CONSTRAINT "ForumAttachment_pendingSubmissionId_fkey"
  FOREIGN KEY ("pendingSubmissionId") REFERENCES "ModerationSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Constraints Prisma cannot express
ALTER TABLE "ForumAttachment" ADD CONSTRAINT "ForumAttachment_exactly_one_parent"
  CHECK ((("topicId" IS NOT NULL)::int + ("postId" IS NOT NULL)::int) = 1);

ALTER TABLE "ForumAttachment" ADD CONSTRAINT "ForumAttachment_size_bounds"
  CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 10485760);
