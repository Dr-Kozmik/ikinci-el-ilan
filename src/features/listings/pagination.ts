import 'server-only';
import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { marketplaceIdSchema, priceKurusSchema } from './contracts';

const cursorSchema = z.strictObject({
  scope: z.enum(['newest', 'price-asc', 'price-desc', 'own', 'favorites']),
  id: marketplaceIdSchema,
  date: z.iso.datetime({ precision: 3 }),
  price: priceKurusSchema.optional(),
});

type CursorScope = z.infer<typeof cursorSchema>['scope'];
type CursorRecord = { id: string; createdAt: Date; priceKurus?: number };

export function encodeListingCursor(scope: CursorScope, row: CursorRecord): string {
  const price = scope === 'price-asc' || scope === 'price-desc' ? row.priceKurus : undefined;
  return Buffer.from(JSON.stringify({
    scope,
    id: row.id,
    date: row.createdAt.toISOString(),
    price,
  })).toString('base64url');
}

export function decodeListingCursor(cursor: string | undefined, scope: CursorScope) {
  if (cursor === undefined) return null;

  try {
    const buffer = Buffer.from(cursor, 'base64url');
    if (buffer.toString('base64url') === cursor) {
      const value = cursorSchema.parse(JSON.parse(buffer.toString('utf8')));
      const expectsPrice = scope === 'price-asc' || scope === 'price-desc';
      if (scope === value.scope && expectsPrice === (value.price !== undefined)) {
        return { id: value.id, createdAt: new Date(value.date), priceKurus: value.price };
      }
    }
  } catch {
    // Malformed cursors share one public error.
  }
  throw new AppError('INVALID_CURSOR', 'Sayfalama bilgisi geçersiz.');
}
