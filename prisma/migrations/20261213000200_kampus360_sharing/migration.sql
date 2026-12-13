-- Kampüs360 (ADR-013), part 2: giveaway/swap listings, interest requests without amounts, two-sided
-- delivery confirmation, photo moderation and masked names with animal avatars.

-- AlterTable
ALTER TABLE "ListingImage" ADD COLUMN     "moderationStatus" "ImageModerationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "receivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "avatar" "Avatar" NOT NULL DEFAULT 'CAT';

-- CreateIndex
CREATE INDEX "ListingImage_moderationStatus_createdAt_id_idx" ON "ListingImage"("moderationStatus", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "ListingImage" ADD CONSTRAINT "ListingImage_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Photos uploaded before moderation existed were already visible; keep them visible.
UPDATE "ListingImage" SET "moderationStatus" = 'APPROVED';

-- Books carry no price any more. Existing priced listings become swap listings with no amount.
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_price_check";
UPDATE "Listing" SET "priceMode" = 'SWAP', "priceKurus" = 0 WHERE "priceMode" IN ('FIXED', 'NEGOTIABLE');
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_price_check" CHECK (
  "priceMode" IN ('FREE', 'SWAP') AND "priceKurus" = 0
);

-- Interest requests ("talip olma") reuse Offer with amount 0; older offers keep their amounts.
ALTER TABLE "Offer" DROP CONSTRAINT "Offer_amount_positive";
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_amount_nonnegative" CHECK ("amountKurus" >= 0);

-- Handover confirmations only exist on an accepted (or later canceled) agreement.
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_delivery_on_agreement" CHECK (
  ("deliveredAt" IS NULL AND "receivedAt" IS NULL) OR "status" IN ('ACCEPTED', 'CANCELED')
);

-- Names are shown masked ("M**** O****"); mask the names stored before this change.
UPDATE "Profile" SET "displayName" = (
  SELECT string_agg(upper(left(word, 1)) || '****', ' ' ORDER BY position)
  FROM regexp_split_to_table(btrim("displayName"), '\s+') WITH ORDINALITY AS parts(word, position)
  WHERE word <> ''
) WHERE "displayName" !~ '\*';
