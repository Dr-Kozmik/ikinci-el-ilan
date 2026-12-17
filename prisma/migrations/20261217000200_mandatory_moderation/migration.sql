BEGIN;
-- Mandatory admin moderation approval for listings and forum topics (docs/specs/MODERATION_APPROVAL.md, ADR-017).
-- Additive only: no column or table is dropped, no rows are deleted. Safe on an empty database and on one
-- that already holds listings or forum topics.

-- CreateEnum
CREATE TYPE "ContentModerationStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED');

-- CreateEnum
CREATE TYPE "ModerationTarget" AS ENUM ('LISTING', 'FORUM_TOPIC');

-- CreateEnum
CREATE TYPE "SubmissionDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SubmissionKind" AS ENUM ('INITIAL', 'EDIT');

-- CreateEnum
CREATE TYPE "ListingImageRevisionState" AS ENUM ('LIVE', 'PROPOSED', 'PROPOSED_DELETE');

-- AlterEnum (new values are not referenced by any statement in this migration)
ALTER TYPE "NotificationType" ADD VALUE 'MODERATION';

ALTER TYPE "ModerationActionType" ADD VALUE 'APPROVE_LISTING';
ALTER TYPE "ModerationActionType" ADD VALUE 'REJECT_LISTING';
ALTER TYPE "ModerationActionType" ADD VALUE 'REMOVE_LISTING';
ALTER TYPE "ModerationActionType" ADD VALUE 'APPROVE_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'REJECT_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'REMOVE_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'REMOVE_POST';

-- AlterTable Listing
ALTER TABLE "Listing"
  ADD COLUMN "moderationStatus" "ContentModerationStatus" NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "removalReason" TEXT,
  ADD COLUMN "moderatedAt" TIMESTAMP(3),
  ADD COLUMN "moderatedById" TEXT;

-- AlterTable ListingImage
ALTER TABLE "ListingImage"
  ADD COLUMN "revisionState" "ListingImageRevisionState" NOT NULL DEFAULT 'LIVE',
  ADD COLUMN "pendingSubmissionId" TEXT;

-- AlterTable ForumTopic
ALTER TABLE "ForumTopic"
  ADD COLUMN "moderationStatus" "ContentModerationStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "removalReason" TEXT,
  ADD COLUMN "moderatedAt" TIMESTAMP(3),
  ADD COLUMN "moderatedById" TEXT;

-- AlterTable ModerationAction
ALTER TABLE "ModerationAction"
  ADD COLUMN "submissionId" TEXT;

-- CreateTable ModerationSubmission
CREATE TABLE "ModerationSubmission" (
  "id" TEXT NOT NULL,
  "universityId" TEXT NOT NULL,
  "target" "ModerationTarget" NOT NULL,
  "kind" "SubmissionKind" NOT NULL DEFAULT 'INITIAL',
  "listingId" TEXT,
  "topicId" TEXT,
  "authorId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "snapshot" JSONB NOT NULL,
  "decision" "SubmissionDecision" NOT NULL DEFAULT 'PENDING',
  "reason" TEXT,
  "internalNote" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  "decidedById" TEXT,

  CONSTRAINT "ModerationSubmission_pkey" PRIMARY KEY ("id")
);

-- ForeignKeys
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_moderatedById_fkey"
  FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ListingImage" ADD CONSTRAINT "ListingImage_pendingSubmissionId_fkey"
  FOREIGN KEY ("pendingSubmissionId") REFERENCES "ModerationSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_moderatedById_fkey"
  FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_submissionId_fkey"
  FOREIGN KEY ("submissionId") REFERENCES "ModerationSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_universityId_fkey"
  FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_topicId_fkey"
  FOREIGN KEY ("topicId") REFERENCES "ForumTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_decidedById_fkey"
  FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Indexes
CREATE INDEX "Listing_universityId_moderationStatus_status_publishedAt_id_idx"
  ON "Listing"("universityId", "moderationStatus", "status", "publishedAt", "id");

CREATE INDEX "ListingImage_pendingSubmissionId_idx"
  ON "ListingImage"("pendingSubmissionId");

CREATE INDEX "ForumTopic_universityId_moderationStatus_categoryId_lastPos_idx"
  ON "ForumTopic"("universityId", "moderationStatus", "categoryId", "lastPostAt", "id");

CREATE INDEX "ModerationAction_submissionId_idx"
  ON "ModerationAction"("submissionId");

CREATE INDEX "ModerationSubmission_universityId_target_decision_submitted_idx"
  ON "ModerationSubmission"("universityId", "target", "decision", "submittedAt");

CREATE INDEX "ModerationSubmission_listingId_revision_idx"
  ON "ModerationSubmission"("listingId", "revision");

CREATE INDEX "ModerationSubmission_topicId_revision_idx"
  ON "ModerationSubmission"("topicId", "revision");

CREATE INDEX "ModerationSubmission_authorId_submittedAt_idx"
  ON "ModerationSubmission"("authorId", "submittedAt");

-- Constraints Prisma cannot express
ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_target_consistent"
  CHECK (
    ("target" = 'LISTING' AND "listingId" IS NOT NULL AND "topicId" IS NULL)
    OR ("target" = 'FORUM_TOPIC' AND "topicId" IS NOT NULL AND "listingId" IS NULL)
  );

ALTER TABLE "ModerationSubmission" ADD CONSTRAINT "ModerationSubmission_revision_positive"
  CHECK ("revision" >= 1);

-- Partial unique indexes: at most one PENDING submission per target (listing or forum topic).
CREATE UNIQUE INDEX "ModerationSubmission_one_pending_listing_key"
  ON "ModerationSubmission"("listingId")
  WHERE "listingId" IS NOT NULL AND "decision" = 'PENDING';

CREATE UNIQUE INDEX "ModerationSubmission_one_pending_topic_key"
  ON "ModerationSubmission"("topicId")
  WHERE "topicId" IS NOT NULL AND "decision" = 'PENDING';

-- ---------------------------------------------------------------------------------------------
-- Existing data migration (spec section 1):
-- - Listing: DRAFT stays DRAFT; every other listing becomes PENDING with one PENDING submission.
--   (Owner decides whether to bulk-approve legacy listings via scripts/grandfather-approve-listings.ts.)
-- - ForumTopic: OPEN/LOCKED become APPROVED (publishedAt = createdAt); HIDDEN/DELETED become REMOVED.
-- ---------------------------------------------------------------------------------------------
UPDATE "Listing"
SET "moderationStatus" = 'PENDING',
    "submittedAt" = COALESCE("submittedAt", "createdAt")
WHERE "status" <> 'DRAFT';

INSERT INTO "ModerationSubmission" (
  "id",
  "universityId",
  "target",
  "kind",
  "listingId",
  "authorId",
  "revision",
  "snapshot",
  "decision",
  "submittedAt"
)
SELECT
  'mig_sub_' || l."id",
  l."universityId",
  'LISTING'::"ModerationTarget",
  'INITIAL'::"SubmissionKind",
  l."id",
  l."sellerId",
  1,
  jsonb_build_object(
    'title', l."title",
    'description', l."description",
    'category', l."category"::text,
    'condition', l."condition"::text,
    'courseId', l."courseId",
    'priceMode', l."priceMode"::text,
    'imageIds', COALESCE(
      (SELECT jsonb_agg(img."id" ORDER BY img."order" ASC) FROM "ListingImage" img WHERE img."listingId" = l."id"),
      '[]'::jsonb
    )
  ),
  'PENDING'::"SubmissionDecision",
  l."createdAt"
FROM "Listing" l
WHERE l."status" <> 'DRAFT';

UPDATE "ForumTopic"
SET "moderationStatus" = 'APPROVED',
    "publishedAt" = "createdAt",
    "submittedAt" = "createdAt"
WHERE "status" IN ('OPEN', 'LOCKED');

UPDATE "ForumTopic"
SET "moderationStatus" = 'REMOVED',
    "submittedAt" = "createdAt"
WHERE "status" IN ('HIDDEN', 'DELETED');

COMMIT;
