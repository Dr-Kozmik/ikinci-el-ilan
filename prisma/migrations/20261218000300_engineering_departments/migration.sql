-- Engineering faculty flag on Department so registration and profile department pickers
-- list only Akdeniz University Faculty of Engineering departments (10 departments) without
-- deleting legacy non-engineering catalog rows (MAT, KIM).
-- Additive only: existing rows are preserved; only isEngineering is set for the 10 engineering codes.

ALTER TABLE "Department"
  ADD COLUMN "isEngineering" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Department"
SET "isEngineering" = true
WHERE "code" IN ('BM', 'BYM', 'CEV', 'EEM', 'GID', 'INS', 'JEO', 'MAK', 'MBM', 'YZVM');
