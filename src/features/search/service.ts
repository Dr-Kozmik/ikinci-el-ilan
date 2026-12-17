import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { db } from '@/lib/db';
import { isGuest, type Viewer } from '@/lib/viewer';
import { publicListingListWhere } from '@/features/listings/access';
import { CATEGORY_DEFINITIONS, type ListingCategoryValue } from '@/features/listings/categories';
import type { ListingCardDTO, ListingPageDTO } from '@/features/listings/contracts';
import { guestListingCardSelect, listingCardSelect, toGuestListingCard, toListingCard } from '@/features/listings/dto';
import { decodeListingCursor, encodeListingCursor } from '@/features/listings/pagination';
import { searchListingsSchema, type ListingSearchInput } from './contracts';
import { compactSearch, courseSearchKey, expandSearchQuery } from './normalize';

function matchingCategories(query: string): ListingCategoryValue[] {
  const terms = expandSearchQuery(query);
  if (terms.length === 0) return [];
  return CATEGORY_DEFINITIONS.filter((def) =>
    [def.label, def.shortLabel, def.slug, ...def.searchAliases].some((value) => {
      const compactValue = compactSearch(value);
      return compactValue.length > 0 && terms.some((term) => compactValue.includes(term));
    }),
  ).map((def) => def.value);
}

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

async function matchingDepartments(
  tx: Prisma.TransactionClient,
  universityId: string,
  query: string,
  departmentId?: string,
) {
  const terms = expandSearchQuery(query);
  if (terms.length === 0) return [];
  const departments = await tx.department.findMany({
    where: { id: departmentId, universityId },
    select: { id: true, name: true, code: true },
  });
  return departments.filter(({ name, code }) =>
    [name, code].some((value) => {
      const compactValue = compactSearch(value);
      return compactValue.length > 0 && terms.some((term) => compactValue.includes(term));
    }),
  );
}

export async function searchListings(actor: Viewer, input: ListingSearchInput = {}): Promise<ListingPageDTO> {
  const filters = searchListingsSchema.parse(input);
  const { sort, limit, course, department, condition, category, materialType, fileKind } = filters;
  const cursor = decodeListingCursor(filters.cursor, sort);
  const query = compactSearch(filters.q ?? '');

  return db.$transaction(async (tx) => {
    const baseWhere = [
      Prisma.sql`l."universityId" = ${actor.universityId} AND l."moderationStatus" = 'APPROVED' AND l.status IN ('ACTIVE', 'RESERVED')`,
    ];
    if (category) baseWhere.push(Prisma.sql`l.category = ${category}::"ListingCategory"`);
    if (materialType) baseWhere.push(Prisma.sql`l."materialType" = ${materialType}::"ListingMaterialType"`);
    if (condition) baseWhere.push(Prisma.sql`l.condition = ${condition}::"ListingCondition"`);
    if (fileKind) {
      baseWhere.push(Prisma.sql`EXISTS (
        SELECT 1 FROM "ListingFile" lf
        WHERE lf."listingId" = l.id
          AND lf."revisionState" IN ('LIVE', 'PROPOSED_DELETE')
          AND lf."fileKind" = ${fileKind}::"ListingFileKind"
      )`);
    }
    if (course) baseWhere.push(Prisma.sql`l."courseId" = ${course}`);
    if (department) baseWhere.push(Prisma.sql`COALESCE(c."departmentId", p."departmentId") = ${department}`);

    if (query) {
      const rawQuery = filters.q ?? '';
      const [courses, departments] = await Promise.all([
        matchingCourses(tx, actor.universityId, rawQuery, course),
        matchingDepartments(tx, actor.universityId, rawQuery, department),
      ]);
      const courseIds = courses.map(({ id }) => id);
      const departmentIds = departments.map(({ id }) => id);
      const categoryMatches = matchingCategories(rawQuery);
      const textTerms = new Set(expandSearchQuery(rawQuery));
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
      if (categoryMatches.length > 0) {
        const categoryValues = categoryMatches.map((value) => Prisma.sql`${value}::"ListingCategory"`);
        clauses.push(Prisma.sql`l.category IN (${Prisma.join(categoryValues)})`);
      }
      if (courseIds.length > 0) {
        clauses.push(Prisma.sql`l."courseId" IN (${Prisma.join(courseIds)})`);
      }
      if (departmentIds.length > 0) {
        clauses.push(Prisma.sql`COALESCE(c."departmentId", p."departmentId") IN (${Prisma.join(departmentIds)})`);
      }
      baseWhere.push(Prisma.sql`(${Prisma.join(clauses, ' OR ')})`);
    }

    const needsDepartmentJoin = Boolean(department || query);
    const departmentTables = needsDepartmentJoin
      ? Prisma.sql`
          LEFT JOIN "Course" c ON c.id = l."courseId" AND c."universityId" = l."universityId"
          LEFT JOIN "Profile" p ON p."userId" = l."sellerId" AND p."universityId" = l."universityId"
        `
      : Prisma.empty;

    const countRows = await tx.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM "Listing" l ${departmentTables}
      WHERE ${Prisma.join(baseWhere, ' AND ')}
    `;
    const totalCount = Number(countRows[0]?.count ?? 0);
    if (totalCount === 0) return { items: [], nextCursor: null, totalCount: 0 };

    const pageWhere = cursor
      ? [
          ...baseWhere,
          Prisma.sql`(COALESCE(l."publishedAt", l."createdAt"), l.id) < (${cursor.date}::timestamp, ${cursor.id})`,
        ]
      : baseWhere;

    const keys = await tx.$queryRaw<{ id: string; sortDate: Date }[]>`
      SELECT l.id, COALESCE(l."publishedAt", l."createdAt") AS "sortDate"
      FROM "Listing" l ${departmentTables}
      WHERE ${Prisma.join(pageWhere, ' AND ')}
      ORDER BY COALESCE(l."publishedAt", l."createdAt") DESC, l.id DESC
      LIMIT ${limit + 1}
    `;
    const page = keys.slice(0, limit);
    if (!page.length) return { items: [], nextCursor: null, totalCount };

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
      totalCount,
    };
  }, { isolationLevel: 'RepeatableRead' });
}
