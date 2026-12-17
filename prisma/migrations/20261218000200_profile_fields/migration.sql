-- Optional profile fields: student/graduate status, class year, and short biography
-- (docs/specs/KAMPUS360_REDESIGN.md §9).
-- Additive only: existing Profile rows remain untouched with NULL values.

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('STUDENT', 'GRADUATE');

-- AlterTable Profile
ALTER TABLE "Profile"
  ADD COLUMN "studentStatus" "StudentStatus",
  ADD COLUMN "classYear" INTEGER,
  ADD COLUMN "bio" TEXT;

-- Constraints Prisma cannot express
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_classYear_bounds"
  CHECK ("classYear" IS NULL OR ("classYear" >= 1 AND "classYear" <= 6));

ALTER TABLE "Profile" ADD CONSTRAINT "Profile_graduate_no_classYear"
  CHECK ("studentStatus" IS DISTINCT FROM 'GRADUATE' OR "classYear" IS NULL);

ALTER TABLE "Profile" ADD CONSTRAINT "Profile_bio_length"
  CHECK ("bio" IS NULL OR char_length("bio") <= 280);
