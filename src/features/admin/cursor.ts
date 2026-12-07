import { AppError } from '@/lib/errors';

/**
 * Keyset cursor shared by every admin list: base64url("<createdAtMs>:<id>"). The alphabet matches the
 * `cursor` pattern in contracts.ts (`[a-zA-Z0-9_-]`).
 */
export type KeysetBoundary = { createdAt: Date; id: string };

export function encodeCursor(row: KeysetBoundary): string {
  return Buffer.from(`${row.createdAt.getTime()}:${row.id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): KeysetBoundary | null {
  if (!cursor) return null;
  const invalid = () => new AppError('INVALID_CURSOR', 'Geçersiz sayfa imleci.', 400);
  let text: string;
  try {
    text = Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    throw invalid();
  }
  const separator = text.indexOf(':');
  const ms = Number(text.slice(0, separator));
  const id = text.slice(separator + 1);
  if (separator < 1 || !Number.isSafeInteger(ms) || !id || !/^[a-zA-Z0-9_-]+$/.test(id)) throw invalid();
  const createdAt = new Date(ms);
  if (Number.isNaN(createdAt.getTime())) throw invalid();
  return { createdAt, id };
}

/** Prisma `where` fragment that continues after `boundary` in (createdAt, id) order. */
export function keysetWhere(boundary: KeysetBoundary | null, direction: 'asc' | 'desc') {
  if (!boundary) return {};
  const op = direction === 'asc' ? 'gt' : 'lt';
  return {
    OR: [
      { createdAt: { [op]: boundary.createdAt } },
      { createdAt: boundary.createdAt, id: { [op]: boundary.id } },
    ],
  };
}

/** Splits `limit + 1` fetched rows into a page and the cursor of its last row. */
export function pageOf<T extends KeysetBoundary>(rows: T[], limit: number): { page: T[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  return { page, nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null };
}
