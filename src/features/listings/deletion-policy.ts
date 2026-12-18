/**
 * Owner deletion policy (ADR-019). Pure so it can be unit tested; the service feeds it the locked listing row
 * and the counts of rows that reference the listing.
 *
 * - BLOCKED: an agreement is in progress (accepted request on an ACTIVE or RESERVED listing). The owner first
 *   cancels it ("Anlaşmayı iptal et / yeniden aç") or completes the two-sided handover.
 * - HARD: nothing outside the owner's own draft references the listing; the row is deleted as before.
 * - SOFT: conversations, requests, reports or moderation submissions reference it; the row stays as DELETED
 *   so chat history, reports and moderation history keep their context.
 */
export type ListingDeletionMode = 'BLOCKED' | 'HARD' | 'SOFT';

export type ListingDeletionFacts = {
  status: string;
  acceptedOfferId: string | null;
  conversations: number;
  offers: number;
  reports: number;
  submissions: number;
};

export const LISTING_IN_DELIVERY_MESSAGE =
  'Teslim süreci devam eden ilan silinemez; önce süreci tamamla ya da iptal et.';

export function decideListingDeletion(facts: ListingDeletionFacts): ListingDeletionMode {
  if (facts.acceptedOfferId && (facts.status === 'ACTIVE' || facts.status === 'RESERVED')) return 'BLOCKED';
  const referenced = facts.conversations + facts.offers + facts.reports + facts.submissions > 0;
  return referenced ? 'SOFT' : 'HARD';
}

export type ListingDeletionResultDTO = { deleted: true; mode: 'HARD' | 'SOFT' };
