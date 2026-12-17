import { describe, expect, it } from 'vitest';
import {
  createListingSchema,
  listingCategorySchema,
  listingConditionSchema,
  listingDeliverySchema,
  listingFileKindSchema,
  listingMaterialTypeSchema,
  listingStateSchema,
  listingStatusSchema,
  marketplaceIdSchema,
  ownListingsSchema,
  paginationSchema,
  priceKurusSchema,
  priceModeSchema,
  submitListingSchema,
  updateListingSchema,
} from '@/features/listings/contracts';

describe('marketplaceIdSchema & enum schemas', () => {
  it('accepts safe alphanumeric/underscore/hyphen IDs and rejects invalid ones', () => {
    expect(marketplaceIdSchema.parse('clx_123-abc')).toBe('clx_123-abc');
    expect(marketplaceIdSchema.safeParse('').success).toBe(false);
    expect(marketplaceIdSchema.safeParse('a'.repeat(129)).success).toBe(false);
    expect(marketplaceIdSchema.safeParse('bad/id').success).toBe(false);
    expect(marketplaceIdSchema.safeParse('bad id').success).toBe(false);
    expect(marketplaceIdSchema.safeParse('../etc').success).toBe(false);
  });

  it('validates allowed categories, material types, file kinds, conditions, statuses, and price modes', () => {
    for (const category of ['BOOK', 'NOTES', 'EQUIPMENT', 'DIGITAL', 'OTHER']) {
      expect(listingCategorySchema.parse(category)).toBe(category);
    }
    expect(listingCategorySchema.safeParse('ELECTRONICS').success).toBe(false);

    for (const materialType of ['PHYSICAL', 'DIGITAL']) {
      expect(listingMaterialTypeSchema.parse(materialType)).toBe(materialType);
    }
    expect(listingMaterialTypeSchema.safeParse('HYBRID').success).toBe(false);

    for (const fileKind of ['PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT', 'IMAGE']) {
      expect(listingFileKindSchema.parse(fileKind)).toBe(fileKind);
    }
    expect(listingFileKindSchema.safeParse('ZIP').success).toBe(false);

    expect(listingConditionSchema.parse('LIKE_NEW')).toBe('LIKE_NEW');
    expect(listingConditionSchema.parse('GOOD')).toBe('GOOD');
    expect(listingConditionSchema.parse('FAIR')).toBe('FAIR');
    expect(listingConditionSchema.safeParse('NEW').success).toBe(false);

    for (const status of ['DRAFT', 'ACTIVE', 'RESERVED', 'SOLD', 'ARCHIVED', 'HIDDEN']) {
      expect(listingStatusSchema.parse(status)).toBe(status);
    }
    expect(listingStatusSchema.safeParse('DELETED').success).toBe(false);

    for (const mode of ['FREE', 'SWAP']) {
      expect(priceModeSchema.parse(mode)).toBe(mode);
    }
    // ADR-013: books carry no price.
    expect(priceModeSchema.safeParse('FIXED').success).toBe(false);
    expect(priceModeSchema.safeParse('NEGOTIABLE').success).toBe(false);
    expect(priceModeSchema.safeParse('AUCTION').success).toBe(false);
  });
});

describe('priceKurusSchema', () => {
  it('accepts non-negative 32-bit integers and rejects floats or negatives', () => {
    expect(priceKurusSchema.parse(0)).toBe(0);
    expect(priceKurusSchema.parse(50_000)).toBe(50_000);
    expect(priceKurusSchema.parse(2_147_483_647)).toBe(2_147_483_647);

    expect(priceKurusSchema.safeParse(-1).success).toBe(false);
    expect(priceKurusSchema.safeParse(499.99).success).toBe(false);
    expect(priceKurusSchema.safeParse(2_147_483_648).success).toBe(false);
    expect(priceKurusSchema.safeParse('50000').success).toBe(false);
  });
});

describe('createListingSchema & updateListingSchema', () => {
  it('trims text fields and accepts valid optional/nullable properties including digital fields and ignored legacy price fields', () => {
    expect(
      createListingSchema.parse({
        title: '  Termodinamik II — Çengel  ',
        description: '  Temiz kullanılmış, az notlu.  ',
        category: 'BOOK',
        materialType: 'PHYSICAL',
        condition: 'GOOD',
        priceMode: 'SWAP',
        priceKurus: 45_000,
        courseId: 'course_mak204',
      }),
    ).toEqual({
      title: 'Termodinamik II — Çengel',
      description: 'Temiz kullanılmış, az notlu.',
      category: 'BOOK',
      materialType: 'PHYSICAL',
      condition: 'GOOD',
      priceMode: 'SWAP',
      priceKurus: 45_000,
      courseId: 'course_mak204',
    });

    expect(
      updateListingSchema.parse({
        category: 'DIGITAL',
        materialType: 'DIGITAL',
        condition: null,
        rightsConfirmed: true,
        courseId: null,
      }),
    ).toEqual({
      category: 'DIGITAL',
      materialType: 'DIGITAL',
      condition: null,
      rightsConfirmed: true,
      courseId: null,
    });

    expect(createListingSchema.parse({})).toEqual({});
  });

  it('strictly rejects privileged fields, unknown fields, and overlong title/description', () => {
    expect(updateListingSchema.safeParse({ sellerId: 'hacker' }).success).toBe(false);
    expect(updateListingSchema.safeParse({ status: 'ACTIVE' }).success).toBe(false);
    expect(updateListingSchema.safeParse({ moderationStatus: 'APPROVED' }).success).toBe(false);
    expect(updateListingSchema.safeParse({ publishedAt: '2026-12-17T00:00:00Z' }).success).toBe(false);
    expect(updateListingSchema.safeParse({ rightsConfirmedAt: '2026-12-17T00:00:00Z' }).success).toBe(false);
    expect(createListingSchema.safeParse({ moderationStatus: 'APPROVED' }).success).toBe(false);
    expect(createListingSchema.safeParse({ status: 'ACTIVE' }).success).toBe(false);
    expect(createListingSchema.safeParse({ publishedAt: '2026-12-17T00:00:00Z' }).success).toBe(false);
    expect(createListingSchema.safeParse({ rightsConfirmedAt: '2026-12-17T00:00:00Z' }).success).toBe(false);
    expect(createListingSchema.safeParse({ sellerId: 'hacker' }).success).toBe(false);
    expect(updateListingSchema.safeParse({ title: 'a'.repeat(121) }).success).toBe(false);
    expect(updateListingSchema.safeParse({ description: 'a'.repeat(3001) }).success).toBe(false);
  });
});

describe('submitListingSchema', () => {
  it('accepts undefined, empty object, and rightsConfirmed boolean while rejecting unknown fields', () => {
    expect(submitListingSchema.parse(undefined)).toBeUndefined();
    expect(submitListingSchema.parse({})).toEqual({});
    expect(submitListingSchema.parse({ rightsConfirmed: true })).toEqual({ rightsConfirmed: true });
    expect(submitListingSchema.parse({ rightsConfirmed: false })).toEqual({ rightsConfirmed: false });

    expect(submitListingSchema.safeParse({ rightsConfirmed: 'yes' }).success).toBe(false);
    expect(submitListingSchema.safeParse({ rightsConfirmed: true, extra: 1 }).success).toBe(false);
    expect(submitListingSchema.safeParse({ moderationStatus: 'APPROVED' }).success).toBe(false);
  });
});

describe('listingDeliverySchema', () => {
  it('accepts only the two handover confirmations', () => {
    expect(listingDeliverySchema.parse({ action: 'DELIVERED' })).toEqual({ action: 'DELIVERED' });
    expect(listingDeliverySchema.parse({ action: 'RECEIVED' })).toEqual({ action: 'RECEIVED' });
    expect(listingDeliverySchema.safeParse({ action: 'SOLD' }).success).toBe(false);
    expect(listingDeliverySchema.safeParse({ action: 'RECEIVED', extra: 1 }).success).toBe(false);
  });
});

describe('listingStateSchema', () => {
  it('accepts valid listing state transition actions strictly', () => {
    for (const action of ['RESERVE', 'SOLD', 'REOPEN', 'ARCHIVE'] as const) {
      expect(listingStateSchema.parse({ action })).toEqual({ action });
    }
    expect(listingStateSchema.safeParse({ action: 'HIDE' }).success).toBe(false);
    expect(listingStateSchema.safeParse({ action: 'PUBLISH' }).success).toBe(false);
    expect(listingStateSchema.safeParse({ action: 'SOLD', reason: 'extra' }).success).toBe(false);
  });
});

describe('paginationSchema & ownListingsSchema', () => {
  it('defaults limit to 20 and coerces numeric query strings', () => {
    expect(paginationSchema.parse({})).toEqual({ limit: 20 });
    expect(paginationSchema.parse({ limit: '15', cursor: 'abc_123-XYZ' })).toEqual({
      limit: 15,
      cursor: 'abc_123-XYZ',
    });
    expect(paginationSchema.parse({ limit: 50 })).toEqual({ limit: 50 });
  });

  it('rejects out-of-range limits, bad cursors, and unknown fields', () => {
    expect(paginationSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: '10.5' }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: '-5' }).success).toBe(false);
    expect(paginationSchema.safeParse({ cursor: 'bad cursor!' }).success).toBe(false);
    expect(paginationSchema.safeParse({ cursor: 'a'.repeat(513) }).success).toBe(false);
    expect(paginationSchema.safeParse({ extra: 'nope' }).success).toBe(false);
  });

  it('validates ownListingsSchema with optional status filter', () => {
    expect(ownListingsSchema.parse({ status: 'RESERVED', limit: '10' })).toEqual({
      status: 'RESERVED',
      limit: 10,
    });
    expect(ownListingsSchema.parse({})).toEqual({ limit: 20 });
    expect(ownListingsSchema.safeParse({ status: 'UNKNOWN' }).success).toBe(false);
    expect(ownListingsSchema.safeParse({ sellerId: 'other-user' }).success).toBe(false);
  });
});
