BEGIN;
-- Forum, admin roles, audit log, generalized Report targets (docs/AUDIT-2026-12.md section 4.2, ADR-010/011).
-- Additive only: no column/table is dropped, no existing value is rewritten except the duplicate-report
-- backfill documented below. Safe on an empty database and on one that already holds data.

-- CreateEnum
CREATE TYPE "ForumTopicStatus" AS ENUM ('OPEN', 'LOCKED', 'HIDDEN', 'DELETED');

-- CreateEnum
CREATE TYPE "ForumPostStatus" AS ENUM ('VISIBLE', 'HIDDEN', 'DELETED');

-- CreateEnum
CREATE TYPE "AccountDeletionStatus" AS ENUM ('OPEN', 'DONE', 'REJECTED');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'ADMIN';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'FORUM';

-- AlterEnum
ALTER TYPE "ReportStatus" ADD VALUE 'IN_REVIEW';

-- AlterEnum (PostgreSQL 12+ allows ADD VALUE inside a transaction; the new values must not be
-- used by any statement in this migration, so predicates below only reference pre-existing values.)
ALTER TYPE "ModerationActionType" ADD VALUE 'HIDE_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'LOCK_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'UNLOCK_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'PIN_TOPIC';
ALTER TYPE "ModerationActionType" ADD VALUE 'HIDE_POST';
ALTER TYPE "ModerationActionType" ADD VALUE 'RESTORE_CONTENT';
ALTER TYPE "ModerationActionType" ADD VALUE 'UNBAN_USER';
ALTER TYPE "ModerationActionType" ADD VALUE 'RESTORE_LISTING';
ALTER TYPE "ModerationActionType" ADD VALUE 'WARN_USER';
ALTER TYPE "ModerationActionType" ADD VALUE 'CHANGE_ROLE';
ALTER TYPE "ModerationActionType" ADD VALUE 'MANAGE_CATEGORY';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "bannedReason" TEXT,
ADD COLUMN     "bannedUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "postId" TEXT,
ADD COLUMN     "targetUserId" TEXT,
ADD COLUMN     "topicId" TEXT;

-- AlterTable
ALTER TABLE "ModerationAction" ALTER COLUMN "reportId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountDeletionRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "AccountDeletionStatus" NOT NULL DEFAULT 'OPEN',
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,

    CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForumCategory" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "ForumCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForumTopic" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ForumTopicStatus" NOT NULL DEFAULT 'OPEN',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "postCount" INTEGER NOT NULL DEFAULT 0,
    "lastPostAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ForumTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForumPost" (
    "id" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ForumPostStatus" NOT NULL DEFAULT 'VISIBLE',
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ForumPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForumTopicFollow" (
    "userId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ForumTopicFollow_pkey" PRIMARY KEY ("userId","topicId")
);

-- CreateIndex
CREATE INDEX "AuditLog_universityId_createdAt_id_idx" ON "AuditLog"("universityId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AccountDeletionRequest_status_createdAt_id_idx" ON "AccountDeletionRequest"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AccountDeletionRequest_userId_createdAt_idx" ON "AccountDeletionRequest"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ForumCategory_universityId_sortOrder_idx" ON "ForumCategory"("universityId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ForumCategory_universityId_slug_key" ON "ForumCategory"("universityId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "ForumCategory_id_universityId_key" ON "ForumCategory"("id", "universityId");

-- CreateIndex
CREATE INDEX "ForumTopic_universityId_categoryId_pinned_lastPostAt_id_idx" ON "ForumTopic"("universityId", "categoryId", "pinned", "lastPostAt", "id");

-- CreateIndex
CREATE INDEX "ForumTopic_universityId_createdAt_id_idx" ON "ForumTopic"("universityId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ForumTopic_authorId_createdAt_idx" ON "ForumTopic"("authorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ForumTopic_id_universityId_key" ON "ForumTopic"("id", "universityId");

-- CreateIndex
CREATE INDEX "ForumPost_topicId_createdAt_id_idx" ON "ForumPost"("topicId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ForumPost_authorId_createdAt_idx" ON "ForumPost"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "ForumTopicFollow_topicId_idx" ON "ForumTopicFollow"("topicId");

-- CreateIndex
CREATE INDEX "Report_assigneeId_status_idx" ON "Report"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "Report_listingId_idx" ON "Report"("listingId");

-- CreateIndex
CREATE INDEX "Report_conversationId_idx" ON "Report"("conversationId");

-- CreateIndex
CREATE INDEX "Report_topicId_idx" ON "Report"("topicId");

-- CreateIndex
CREATE INDEX "Report_postId_idx" ON "Report"("postId");

-- CreateIndex
CREATE INDEX "Report_targetUserId_idx" ON "Report"("targetUserId");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "ForumTopic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ForumPost"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountDeletionRequest" ADD CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountDeletionRequest" ADD CONSTRAINT "AccountDeletionRequest_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumCategory" ADD CONSTRAINT "ForumCategory_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_categoryId_universityId_fkey" FOREIGN KEY ("categoryId", "universityId") REFERENCES "ForumCategory"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumPost" ADD CONSTRAINT "ForumPost_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "ForumTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumPost" ADD CONSTRAINT "ForumPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumTopicFollow" ADD CONSTRAINT "ForumTopicFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForumTopicFollow" ADD CONSTRAINT "ForumTopicFollow_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "ForumTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Report target generalization (F-09). The initial migration already enforced
-- CHECK "Report_one_target" (exactly one of listingId/conversationId), so every existing row has
-- exactly one target and needs no backfill. Replace it by the five-column version; because old rows
-- satisfy the old rule they satisfy the new one (the other three columns are NULL for them).
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "Report" DROP CONSTRAINT "Report_one_target";
ALTER TABLE "Report" ADD CONSTRAINT "Report_exactly_one_target"
  CHECK (num_nonnulls("listingId", "conversationId", "topicId", "postId", "targetUserId") = 1);

-- Backfill before the partial unique indexes: legacy data may hold repeated OPEN reports by the same
-- reporter on the same target (F-09). Keep the oldest one OPEN and mark the repeats DISMISSED (rows are
-- kept, nothing is deleted). Only the pre-existing status values OPEN/DISMISSED are referenced here.
UPDATE "Report" AS r
SET "status" = 'DISMISSED', "updatedAt" = CURRENT_TIMESTAMP
FROM (
  SELECT "id",
         row_number() OVER (
           PARTITION BY "reporterId", "listingId", "conversationId"
           ORDER BY "createdAt", "id"
         ) AS rn
  FROM "Report"
  WHERE "status" = 'OPEN'
) AS d
WHERE r."id" = d."id" AND d.rn > 1;

-- One active (not RESOLVED/DISMISSED, i.e. OPEN or IN_REVIEW) report per reporter and target.
-- Written as "NOT IN (terminal)" so the predicate never mentions the freshly added IN_REVIEW value.
CREATE UNIQUE INDEX "Report_active_reporter_listing_key" ON "Report"("reporterId", "listingId")
  WHERE "listingId" IS NOT NULL AND "status" NOT IN ('RESOLVED', 'DISMISSED');
CREATE UNIQUE INDEX "Report_active_reporter_conversation_key" ON "Report"("reporterId", "conversationId")
  WHERE "conversationId" IS NOT NULL AND "status" NOT IN ('RESOLVED', 'DISMISSED');
CREATE UNIQUE INDEX "Report_active_reporter_topic_key" ON "Report"("reporterId", "topicId")
  WHERE "topicId" IS NOT NULL AND "status" NOT IN ('RESOLVED', 'DISMISSED');
CREATE UNIQUE INDEX "Report_active_reporter_post_key" ON "Report"("reporterId", "postId")
  WHERE "postId" IS NOT NULL AND "status" NOT IN ('RESOLVED', 'DISMISSED');
CREATE UNIQUE INDEX "Report_active_reporter_user_key" ON "Report"("reporterId", "targetUserId")
  WHERE "targetUserId" IS NOT NULL AND "status" NOT IN ('RESOLVED', 'DISMISSED');

-- ---------------------------------------------------------------------------------------------
-- Admin / account tables
-- ---------------------------------------------------------------------------------------------
-- At most one open account-deletion request per user.
CREATE UNIQUE INDEX "AccountDeletionRequest_one_open_per_user_key" ON "AccountDeletionRequest"("userId")
  WHERE "status" = 'OPEN';
ALTER TABLE "AccountDeletionRequest" ADD CONSTRAINT "AccountDeletionRequest_resolution_consistent"
  CHECK (("status" = 'OPEN') = ("resolvedAt" IS NULL));

-- AuditLog is append-only. UPDATE/DELETE are rejected unless the session explicitly sets
-- kampus.audit_purge = 'on' (used only by test cleanup and maintenance; never by application code).
CREATE FUNCTION "kampus_audit_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('kampus.audit_purge', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'AuditLog is append-only (% rejected)', TG_OP;
END;
$$;
CREATE TRIGGER "AuditLog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "kampus_audit_immutable"();

-- ---------------------------------------------------------------------------------------------
-- Forum invariants Prisma cannot express
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "ForumCategory" ADD CONSTRAINT "ForumCategory_slug_format"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") BETWEEN 2 AND 60);
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_title_length"
  CHECK (char_length("title") BETWEEN 5 AND 140);
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_body_length"
  CHECK (char_length("body") BETWEEN 10 AND 5000);
ALTER TABLE "ForumTopic" ADD CONSTRAINT "ForumTopic_postCount_nonnegative"
  CHECK ("postCount" >= 0);
ALTER TABLE "ForumPost" ADD CONSTRAINT "ForumPost_body_length"
  CHECK (char_length("body") BETWEEN 1 AND 3000);

-- ---------------------------------------------------------------------------------------------
-- Forum search (pg_trgm). pg_trgm is a trusted extension (PostgreSQL 13+), so the database owner may
-- create it. "kampus_fold" folds Turkish letters and case so ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c and İ/I match;
-- queries must use the same expression, e.g. kampus_fold("title") LIKE '%' || kampus_fold($1) || '%'
-- or kampus_fold("title") % kampus_fold($1), for the GIN indexes to apply.
-- ---------------------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE FUNCTION "kampus_fold"(input text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT lower(translate(input, 'İIıŞşĞğÜüÖöÇçÂâÎîÛû', 'iiissgguuooccaaiiuu')) $$;

CREATE INDEX "ForumTopic_title_trgm_idx" ON "ForumTopic" USING gin ("kampus_fold"("title") gin_trgm_ops);
CREATE INDEX "ForumTopic_body_trgm_idx" ON "ForumTopic" USING gin ("kampus_fold"("body") gin_trgm_ops);
CREATE INDEX "ForumPost_body_trgm_idx" ON "ForumPost" USING gin ("kampus_fold"("body") gin_trgm_ops);

COMMIT;
