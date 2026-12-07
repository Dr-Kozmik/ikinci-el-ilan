import { z } from 'zod';
import { AppError } from '@/lib/errors';

/**
 * Opaque keyset cursors (base64url JSON). The `scope` keeps a cursor from one list from being accepted by
 * another. Every malformed cursor answers the same public 400.
 */
export function encodeCursor(scope: string, payload: Record<string, string | boolean>): string {
  return Buffer.from(JSON.stringify({ scope, ...payload })).toString('base64url');
}

export function decodeCursor<T extends z.ZodType>(scope: string, cursor: string | undefined, shape: T): z.output<T> | null {
  if (cursor === undefined) return null;
  try {
    const buffer = Buffer.from(cursor, 'base64url');
    if (buffer.toString('base64url') === cursor) {
      const raw: unknown = JSON.parse(buffer.toString('utf8'));
      if (typeof raw === 'object' && raw !== null && (raw as { scope?: unknown }).scope === scope) {
        return shape.parse(raw) as z.output<T>;
      }
    }
  } catch {
    // fall through: malformed cursors share one error
  }
  throw new AppError('INVALID_CURSOR', 'Sayfalama bilgisi geçersiz.', 400);
}

export const cursorDate = z.iso.datetime({ precision: 3 });
export const cursorId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
