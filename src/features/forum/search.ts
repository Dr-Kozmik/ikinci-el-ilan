import 'server-only';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isGuest, type Viewer } from '@/lib/viewer';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { blockedUserIds } from './access';
import { forumSearchQuerySchema, type ForumSearchPageDTO, type ForumSearchQueryInput } from './contracts';
import { cursorDate, cursorId, decodeCursor, encodeCursor } from './cursor';
import { escapeLike, searchSnippet, searchTerms } from './policy';

/**
 * Forum search: PostgreSQL pg_trgm on `kampus_fold(...)` expressions. The expressions below are written exactly
 * like the GIN indexes in migration 20261206000100 (`kampus_fold("title")`, `kampus_fold("body")`), so
 * `LIKE '%term%'` is served by the trigram indexes. `kampus_fold` folds ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c and case,
 * both on the column and on the user's term. Every term must match (title or body); results are newest first.
 * Only content that is visible to everybody (OPEN/LOCKED topics, VISIBLE replies) is searchable, and content of
 * users the searcher blocked is left out. Guests (ADR-012) search the same public content of the default campus, without author ids.
 */

const searchCursor = z.object({ at: cursorDate, id: cursorId });

type SearchRow = {
  kind: 'topic' | 'post';
  topicId: string;
  postId: string | null;
  createdAt: Date;
  rid: string;
  topicTitle: string;
  content: string;
  categorySlug: string;
  categoryName: string;
  authorId: string;
  authorName: string | null;
};

const like = (column: string, term: string) =>
  Prisma.sql`kampus_fold(${Prisma.raw(column)}) LIKE '%' || kampus_fold(${escapeLike(term)}) || '%'`;

function matchAll(columns: string[], terms: string[]) {
  return Prisma.join(
    terms.map((term) => Prisma.sql`(${Prisma.join(columns.map((column) => like(column, term)), ' OR ')})`),
    ' AND ',
  );
}

export async function searchForum(actor: Viewer, rawInput: ForumSearchQueryInput): Promise<ForumSearchPageDTO> {
  const input = forumSearchQuerySchema.parse(rawInput);
  const terms = searchTerms(input.q);
  if (terms.length === 0) throw new AppError('VALIDATION_ERROR', 'En az 2 karakter yaz.', 400);
  // Guests are throttled per client IP by the entry point (`enforceGuestRead`); members per user.
  const guest = isGuest(actor);
  if (!guest) await enforceRateLimit(RATE_LIMITS.forumSearch, actor.userId);
  const boundary = decodeCursor('forum-search', input.cursor, searchCursor);
  const blocked = guest ? [] : await blockedUserIds(actor.userId);

  const category = input.category ? Prisma.sql`AND c."slug" = ${input.category}` : Prisma.empty;
  const notBlocked = (column: string) =>
    blocked.length ? Prisma.sql`AND ${Prisma.raw(column)} NOT IN (${Prisma.join(blocked)})` : Prisma.empty;
  const after = boundary
    ? Prisma.sql`WHERE ("createdAt" < ${boundary.at}::timestamp OR ("createdAt" = ${boundary.at}::timestamp AND "rid" < ${boundary.id}))`
    : Prisma.empty;

  const rows = await db.$queryRaw<SearchRow[]>(Prisma.sql`
    SELECT * FROM (
      SELECT 'topic'::text AS "kind", t."id" AS "topicId", NULL::text AS "postId", t."createdAt" AS "createdAt",
             t."id" AS "rid", t."title" AS "topicTitle", t."body" AS "content",
             c."slug" AS "categorySlug", c."name" AS "categoryName", t."authorId" AS "authorId", p."displayName" AS "authorName"
      FROM "ForumTopic" t
      JOIN "ForumCategory" c ON c."id" = t."categoryId"
      LEFT JOIN "Profile" p ON p."userId" = t."authorId"
      WHERE t."universityId" = ${actor.universityId}
        AND t."moderationStatus" = 'APPROVED'
        AND t."status" IN ('OPEN', 'LOCKED')
        ${notBlocked('t."authorId"')}
        ${category}
        AND ${matchAll(['t."title"', 't."body"'], terms)}
      UNION ALL
      SELECT 'post'::text, t."id", fp."id", fp."createdAt",
             fp."id", t."title", fp."body",
             c."slug", c."name", fp."authorId", p."displayName"
      FROM "ForumPost" fp
      JOIN "ForumTopic" t ON t."id" = fp."topicId"
      JOIN "ForumCategory" c ON c."id" = t."categoryId"
      LEFT JOIN "Profile" p ON p."userId" = fp."authorId"
      WHERE t."universityId" = ${actor.universityId}
        AND t."moderationStatus" = 'APPROVED'
        AND t."status" IN ('OPEN', 'LOCKED')
        AND fp."status" = 'VISIBLE'
        ${notBlocked('fp."authorId"')}
        ${notBlocked('t."authorId"')}
        ${category}
        AND ${matchAll(['fp."body"'], terms)}
    ) AS hit
    ${after}
    ORDER BY "createdAt" DESC, "rid" DESC
    LIMIT ${input.limit + 1}
  `);

  const page = rows.slice(0, input.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((row) => ({
      kind: row.kind,
      topicId: row.topicId,
      postId: row.postId,
      category: { slug: row.categorySlug, name: row.categoryName },
      topicTitle: row.topicTitle,
      snippet: searchSnippet(row.content, terms),
      author: guest
        ? { displayName: row.authorName ?? 'Kampüs üyesi' }
        : { id: row.authorId, displayName: row.authorName ?? 'Kampüs üyesi' },
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last
        ? encodeCursor('forum-search', { at: last.createdAt.toISOString(), id: last.rid })
        : null,
  };
}
