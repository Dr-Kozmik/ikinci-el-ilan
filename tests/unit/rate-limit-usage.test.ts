import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wired: [string, string][] = [
  ['src/features/conversations/service.ts', 'RATE_LIMITS.message'],
  ['src/features/offers/service.ts', 'RATE_LIMITS.offer'],
  ['src/features/listings/service.ts', 'RATE_LIMITS.listingCreate'],
  ['src/features/listings/service.ts', 'RATE_LIMITS.listingDelete'],
  ['src/features/conversations/service.ts', 'RATE_LIMITS.conversationClear'],
  ['src/features/listings/images.ts', 'RATE_LIMITS.listingImage'],
  ['src/features/favorites/service.ts', 'RATE_LIMITS.favorite'],
  ['src/features/profiles/service.ts', 'RATE_LIMITS.profileUpdate'],
];

describe('F-05 write endpoints use the shared rate limiter', () => {
  it.each(wired)('%s enforces %s before doing work', (file, rule) => {
    const source = readFileSync(file, 'utf8');
    expect(source).toContain(`enforceRateLimit(${rule}`);
  });

  it('interest requests use the offer quota; counteroffers are disabled (ADR-013)', () => {
    const source = readFileSync('src/features/offers/service.ts', 'utf8');
    expect(source.match(/enforceRateLimit\(RATE_LIMITS\.offer/g)).toHaveLength(1);
    expect(source).toContain('COUNTER_DISABLED');
  });
});
