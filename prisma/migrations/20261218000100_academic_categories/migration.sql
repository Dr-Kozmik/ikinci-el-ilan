-- Academic sharing categories, material types, digital resource files, and rights confirmation
-- (docs/specs/KAMPUS360_REDESIGN.md §4).
-- Additive only: no enum value, column, or table is dropped; existing Listing rows keep their
-- condition and priceMode values untouched.

-- AlterEnum
ALTER TYPE "ListingCategory" ADD VALUE 'NOTES';
ALTER TYPE "ListingCategory" ADD VALUE 'EQUIPMENT';
ALTER TYPE "ListingCategory" ADD VALUE 'DIGITAL';
ALTER TYPE "ListingCategory" ADD VALUE 'OTHER';

-- CreateEnum
CREATE TYPE "ListingMaterialType" AS ENUM ('PHYSICAL', 'DIGITAL');

-- CreateEnum
CREATE TYPE "ListingFileKind" AS ENUM ('PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT', 'IMAGE');

-- AlterTable Listing
ALTER TABLE "Listing"
  ALTER COLUMN "condition" DROP NOT NULL,
  ADD COLUMN "materialType" "ListingMaterialType" NOT NULL DEFAULT 'PHYSICAL',
  ADD COLUMN "rightsConfirmedAt" TIMESTAMP(3);

-- CreateTable ListingFile
CREATE TABLE "ListingFile" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "fileKind" "ListingFileKind" NOT NULL,
  "revisionState" "ListingImageRevisionState" NOT NULL DEFAULT 'LIVE',
  "pendingSubmissionId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ListingFile_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "ListingFile_storageKey_key" ON "ListingFile"("storageKey");
CREATE INDEX "ListingFile_listingId_createdAt_id_idx" ON "ListingFile"("listingId", "createdAt", "id");
CREATE INDEX "ListingFile_listingId_fileKind_idx" ON "ListingFile"("listingId", "fileKind");
CREATE INDEX "ListingFile_pendingSubmissionId_idx" ON "ListingFile"("pendingSubmissionId");
CREATE INDEX "Listing_uni_mod_status_cat_mat_pub_id_idx"
  ON "Listing"("universityId", "moderationStatus", "status", "category", "materialType", "publishedAt", "id");

-- ForeignKeys
ALTER TABLE "ListingFile" ADD CONSTRAINT "ListingFile_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ListingFile" ADD CONSTRAINT "ListingFile_pendingSubmissionId_fkey"
  FOREIGN KEY ("pendingSubmissionId") REFERENCES "ModerationSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Constraints Prisma cannot express
ALTER TABLE "ListingFile" ADD CONSTRAINT "ListingFile_size_bounds"
  CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 20971520);

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_physical_condition_required"
  CHECK ("materialType" = 'DIGITAL' OR "condition" IS NOT NULL);
