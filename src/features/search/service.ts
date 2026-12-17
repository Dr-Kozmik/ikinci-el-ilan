import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { isGuest, type Viewer } from '@/lib/viewer';
import { publicListingListWhere } from '@/features/listings/access';
import type { ListingCardDTO, ListingPageDTO } from '@/features/listings/contracts';
import { guestListingCardSelect, listingCardSelect, toGuestListingCard, toListingCard } from '@/features/listings/dto';
import { decodeListingCursor, encodeListingCursor } from '@/features/listings/pagination';
import { searchListingsSchema, type ListingSearchInput } from './contracts';
import { compactSearch, courseSearchKey, expandSearchQuery } from './normalize';

async function matchingCourses(tx: Prisma.TransactionClient, universityId: string, query: string, courseId?: string) {
  const terms = expandSearchQuery(query);
  const aliasKey = courseSearchKey(query);
  const courses = await tx.course.findMany({
    where: { id: courseId, universityId },
    select: { id: true, name: true, code: true, aliases: { select: { alias: true } } },
  });
  return courses.filter(({ name, code, aliases }) =>
    [name, code, ...aliases.map(({ alias }) => alias)].some((value) => {
      const compactValue = compactSearch(value);
      return (
        terms.some((term) => compactValue.includes(term)) ||
        (aliasKey.length > 0 && courseSearchKey(value) === aliasKey)
      );
    }),
  );
}

export async function searchListings(actor: Viewer, input: ListingSearchInput = {}): Promise<ListingPageDTO> {
  const filters = searchListingsSchema.parse(input);
  const { sort, limit, course, department, min, max, condition, category, mode } = filters;
  const cursor = decodeListingCursor(filters.cursor, sort);
  const query = compactSearch(filters.q ?? '');

  return db.$transaction(async (tx) => {
    const where = [
      Prisma.sql`l."universityId" = ${actor.universityId} AND l."moderationStatus" = 'APPROVED' AND l.status IN ('ACTIVE', 'RESERVED')`,
    ];
    if (category) where.push(Prisma.sql`l.category = ${category}::"ListingCategory"`);
    if (condition) where.push(Prisma.sql`l.condition = ${condition}::"ListingCondition"`);
    if (mode) where.push(Prisma.sql`l."priceMode" = ${mode}::"PriceMode"`);
    if (course) where.push(Prisma.sql`l."courseId" = ${course}`);
    if (department) where.push(Prisma.sql`COALESCE(c."departmentId", p."departmentId") = ${department}`);
    if (min !== undefined) where.push(Prisma.sql`l."priceKurus" >= ${min}`);
    if (max !== undefined) where.push(Prisma.sql`l."priceKurus" <= ${max}`);

    if (query) {
      const courses = await matchingCourses(tx, actor.universityId, filters.q ?? '', course);
      const courseIds = courses.map(({ id }) => id);
      const textTerms = new Set(expandSearchQuery(filters.q ?? ''));
      for (const matched of courses) {
        const compactName = compactSearch(matched.name);
        if (compactName) textTerms.add(compactName);
        for (const variant of expandSearchQuery(matched.name)) {
          textTerms.add(variant);
        }
      }
      const normalizedHaystack = Prisma.sql`regexp_replace(
        translate(normalize(l.title || ' ' || l.description, NFKD),
          'ABCDEFGHIJKLMNOPQRSTUVWXYZı', 'abcdefghijklmnopqrstuvwxyzi') COLLATE "C",
        '[^a-z0-9]', '', 'g')`;
      const clauses = [...textTerms].map(
        (term) => Prisma.sql`strpos(${normalizedHaystack}, ${term}) > 0`,
      );
      if (courseIds.length > 0) {
        clauses.push(Prisma.sql`l."courseId" IN (${Prisma.join(courseIds)})`);
      }
      where.push(Prisma.sql`(${Prisma.join(clauses, ' OR ')})`);
    }

    if (cursor) {
      const byDate = Prisma.sql`(COALESCE(l."publishedAt", l."createdAt"), l.id) < (${cursor.date}::timestamp, ${cursor.id})`;
      if (sort === 'newest') where.push(byDate);
      else {
        const operator = sort === 'price-asc' ? Prisma.sql`>` : Prisma.sql`<`;
        where.push(Prisma.sql`(l."priceKurus" ${operator} ${cursor.priceKurus}
          OR (l."priceKurus" = ${cursor.priceKurus} AND ${byDate}))`);
      }
    }

    const ordering = {
      newest: Prisma.empty,
      'price-asc': Prisma.sql`l."priceKurus" ASC,`,
      'price-desc': Prisma.sql`l."priceKurus" DESC,`,
    }[sort];
    const departmentTables = department ? Prisma.sql`
      LEFT JOIN "Course" c ON c.id = l."courseId" AND c."universityId" = l."universityId"
      LEFT JOIN "Profile" p ON p."userId" = l."sellerId" AND p."universityId" = l."universityId"
    ` : Prisma.empty;
    const keys = await tx.$queryRaw<{ id: string; sortDate: Date; priceKurus: number }[]>`
      SELECT l.id, COALESCE(l."publishedAt", l."createdAt") AS "sortDate", l."priceKurus"
      FROM "Listing" l ${departmentTables}
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY ${ordering} COALESCE(l."publishedAt", l."createdAt") DESC, l.id DESC
      LIMIT ${limit + 1}
    `;
    const page = keys.slice(0, limit);
    if (!page.length) return { items: [], nextCursor: null };

    const ids: Prisma.ListingWhereInput = {
      id: { in: page.map(({ id }) => id) },
      ...publicListingListWhere(actor.universityId),
    };
    const cards = new Map<string, ListingCardDTO>();
    if (isGuest(actor)) {
      const rows = await tx.listing.findMany({ where: ids, select: guestListingCardSelect() });
      for (const row of rows) cards.set(row.id, toGuestListingCard(row));
    } else {
      const rows = await tx.listing.findMany({ where: ids, select: listingCardSelect(actor) });
      for (const row of rows) cards.set(row.id, toListingCard(row));
    }
    return {
      items: page.flatMap(({ id }) => cards.get(id) ?? []),
      nextCursor: keys.length > limit ? encodeListingCursor(sort, page[page.length - 1]) : null,
    };
  }, { isolationLevel: 'RepeatableRead' });
}
