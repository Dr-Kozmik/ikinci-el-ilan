-- Kampüs360 (ADR-013), part 1: new enum values and types. Kept in its own migration because a value
-- added with ALTER TYPE ... ADD VALUE cannot be used in the same transaction that adds it.

-- CreateEnum
CREATE TYPE "ImageModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "Avatar" AS ENUM ('CAT', 'DOG', 'PENGUIN', 'FOX', 'OWL', 'RABBIT', 'BEAR', 'PANDA');

-- AlterEnum
ALTER TYPE "PriceMode" ADD VALUE 'SWAP';
