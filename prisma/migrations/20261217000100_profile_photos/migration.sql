-- Additive: existing profiles keep their animal avatar and all verification data.
ALTER TABLE "Profile"
  ADD COLUMN "photoId" TEXT,
  ADD COLUMN "photoStorageKey" TEXT,
  ADD COLUMN "photoMimeType" TEXT,
  ADD COLUMN "photoSizeBytes" INTEGER,
  ADD COLUMN "photoStatus" "ImageModerationStatus" NOT NULL DEFAULT 'PENDING';
CREATE UNIQUE INDEX "Profile_photoId_key" ON "Profile"("photoId");
CREATE UNIQUE INDEX "Profile_photoStorageKey_key" ON "Profile"("photoStorageKey");
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_photo_complete" CHECK (
 ("photoId" IS NULL AND "photoStorageKey" IS NULL AND "photoMimeType" IS NULL AND "photoSizeBytes" IS NULL)
 OR ("photoId" IS NOT NULL AND "photoStorageKey" IS NOT NULL AND "photoMimeType" IS NOT NULL AND "photoSizeBytes" IS NOT NULL AND "photoMimeType" = 'image/webp' AND "photoSizeBytes" > 0)
);
