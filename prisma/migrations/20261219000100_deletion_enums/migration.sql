-- Owner deletion (ADR-019), part 1: new enum value. Kept in its own migration because a value added with
-- ALTER TYPE ... ADD VALUE cannot be used in the same transaction that adds it (see 20261213000100).

-- AlterEnum
ALTER TYPE "ListingStatus" ADD VALUE 'DELETED';
