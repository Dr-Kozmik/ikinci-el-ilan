# ADR-013 — Kampüs360: giving and swapping books, masked identities, photo moderation, two-sided handover
Date: 2026-12-13. Status: accepted (owner request, relayed from a teammate). Supersedes the price/offer parts of ADR-002,
the "price mode / bold price" parts of DESIGN.md and the working name "kampüs.".

## Context
The product owner asked for six changes: (1) rename to Kampüs360; (2) books carry no price, a listing is either a free
giveaway or a swap and interested students mark interest; (3) members never see real names (only "M**** O****") and
pick an animal avatar instead of a profile photo; (4) only student e-mail sign-in; (5) uploaded photos are checked
before anyone sees them; (6) handover is confirmed by both sides: the giver marks delivered, the receiver marks received.

## Decision
- **Name.** UI, metadata, manifest, OTP mail subject and wordmark say Kampüs360. Package name and identifiers stay.
- **No price.** `PriceMode` gains `SWAP`; new listings accept only `FREE` (karşılıksız) and `SWAP` (takas) and always store
  `priceKurus = 0` (`Listing_price_check` now enforces exactly that). `FIXED`/`NEGOTIABLE` stay in the enum as legacy values
  only; the migration turns existing priced listings into `SWAP`. Search gains a `mode` filter; price filters/sorts are
  gone from the UI (server keeps accepting them, harmless with every price at 0).
- **Interest requests ("Talip ol") reuse `Offer`** with `amountKurus = 0` (constraint relaxed to `>= 0`; older offers keep
  their amounts). Reusing it keeps the tested row locks, the "one accepted agreement per listing" unique index, realtime
  events and notifications. Only the conversation's buyer can request, one open request per member and listing (asking
  again returns it). Counteroffers are disabled (`COUNTER_DISABLED`, 409). The owner sees all requesters on the listing
  page ("Bu kişiye ver" = accept, "Reddet") and in chat. For swaps the requester may add what they offer; it is sent as a
  normal chat message. Rejected alternative: a separate `ListingRequest` table, which would duplicate the agreement logic.
- **Two-sided handover.** `Offer.deliveredAt` / `receivedAt` on the accepted agreement; `POST /api/listings/[id]/delivery`
  `{action: DELIVERED|RECEIVED}`. Only the owner may send DELIVERED, only the other party RECEIVED, others get 404.
  Idempotent; both set => listing `SOLD`, shown as "Teslim edildi". The manual `SOLD` state action now answers
  `DELIVERY_CONFIRMATION_REQUIRED`. Each confirmation notifies the other side and emits `listing.updated`.
  `Offer_delivery_on_agreement` keeps the timestamps on ACCEPTED/CANCELED offers only.
- **Masked names, animal avatars.** `profileInput` masks the name before it is stored (`features/profiles/identity.ts`:
  first letter of every word + `****`, Turkish upper case, fixed length so the real length does not leak); the real name is
  never persisted. The migration masks existing names. `Profile.avatar` (CAT, DOG, PENGUIN, FOX, OWL, RABBIT, BEAR, PANDA,
  default CAT) is chosen at onboarding and in the profile; there is no photo upload for people. Avatars show on the
  listing page, requests, chat and profiles. Admin screens keep the masked name plus the e-mail they already had.
- **Student e-mail only.** Already true: only `@ogr.akdeniz.edu.tr` (student subdomain) can request or use an OTP and every
  session is re-checked (`features/auth/policy.ts`, `lib/auth.ts`). No change.
- **Photo moderation.** `ListingImage.moderationStatus` PENDING (default) / APPROVED / REJECTED with reviewer and time.
  Every read path (cards, detail, conversation summary, `/api/images/[id]`) shows only APPROVED photos, except to the owner
  (sees all with a status badge) and campus moderators. Queue at `/yonetim/fotograflar` (`GET /api/admin/images`,
  `POST /api/admin/images/[id]` `{decision, reason}`), oldest first; decisions are audited (`APPROVE_IMAGE`,
  `REJECT_IMAGE`, target `LISTING_IMAGE`); a rejection notifies the owner with the reason. Existing photos were approved
  by the migration because they were already public. Automatic NSFW detection was not added (needs a model or an
  external service; possible follow-up).

## Consequences
- Migrations `20261213000100_kampus360_enums` and `20261213000200_kampus360_sharing` change existing data (names masked,
  priced listings become swaps, photos approved). This is not reversible for names.
- Listing photos appear only after a moderator acts, so the moderation queue needs an owner.
- E2E specs were updated to the new flow but not run in this change (they need Mailpit and MinIO).

## Verification
`pnpm typecheck`, `pnpm lint`, `pnpm test` (173), `pnpm test:integration` (201, incl. `tests/integration/kampus360.test.ts`),
`pnpm build`, all on PostgreSQL 16 with both new migrations applied.
