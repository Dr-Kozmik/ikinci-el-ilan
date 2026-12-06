import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { writeAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { assertAdmin, assertModerator, type Actor } from '@/lib/permissions';
import { createNotification } from '@/features/notifications/service';
import { ACTIVE_REPORT_STATUSES } from '@/features/moderation/contracts';
import {
  banUserSchema,
  canActOnUser,
  canBanForDuration,
  changeRoleSchema,
  listAdminUsersQuerySchema,
  unbanUserSchema,
  warnUserSchema,
  type AdminUserDTO,
  type AdminUserPageDTO,
  type ListAdminUsersQueryInput,
  type UserRoleValue,
} from './contracts';
import { decodeCursor, keysetWhere, pageOf } from './cursor';
import { banExpiry, isBanActive } from './rules';


/**
 * Lifts temporary bans whose `bannedUntil` has passed (ADR-011 item 6). Called lazily by the admin user
 * list; login/session code (Paket D, auth.ts) should call it too, because `getVerifiedIdentity` only
 * looks at `banned` and an expired temporary ban otherwise stays in force until someone lists users.
 */
export async function liftExpiredBans(now: Date = new Date()): Promise<number> {
  const result = await db.user.updateMany({
    where: { banned: true, bannedUntil: { not: null, lte: now } },
    data: { banned: false, bannedUntil: null, bannedReason: null },
  });
  return result.count;
}

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: UserRoleValue;
  banned: boolean;
  bannedUntil: Date | null;
  bannedReason: string | null;
  createdAt: Date;
  profile: { displayName: string } | null;
  _count: { listings: number; forumTopics: number; forumPosts: number; reportsAgainst: number };
};

function toDTO(row: UserRow): AdminUserDTO {
  return {
    id: row.id,
    email: row.email,
    displayName: row.profile?.displayName ?? row.name,
    role: row.role,
    banned: row.banned,
    bannedUntil: row.bannedUntil?.toISOString() ?? null,
    bannedReason: row.bannedReason,
    createdAt: row.createdAt.toISOString(),
    counts: {
      listings: row._count.listings,
      forumTopics: row._count.forumTopics,
      forumPosts: row._count.forumPosts,
      activeReportsAgainst: row._count.reportsAgainst,
    },
  };
}

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  banned: true,
  bannedUntil: true,
  bannedReason: true,
  createdAt: true,
  profile: { select: { displayName: true } },
  _count: {
    select: {
      listings: true,
      forumTopics: true,
      forumPosts: true,
      reportsAgainst: { where: { status: { in: [...ACTIVE_REPORT_STATUSES] } } },
    },
  },
} satisfies Prisma.UserSelect;

export async function listAdminUsers(actor: Actor, input: ListAdminUsersQueryInput): Promise<AdminUserPageDTO> {
  assertModerator(actor);
  const { q, role, banned, cursor, limit } = listAdminUsersQuerySchema.parse(input);
  await liftExpiredBans();
  const rows = await db.user.findMany({
    where: {
      profile: { universityId: actor.universityId },
      ...(role ? { role } : {}),
      ...(banned === undefined ? {} : { banned }),
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
              { profile: { displayName: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
      ...keysetWhere(decodeCursor(cursor), 'desc'),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: userSelect,
  });
  const { page, nextCursor } = pageOf(rows, limit);
  return { items: page.map(toDTO), nextCursor };
}

export async function getAdminUser(actor: Actor, userId: string): Promise<AdminUserDTO> {
  assertModerator(actor);
  await liftExpiredBans();
  const row = await db.user.findFirst({
    where: { id: userId, profile: { universityId: actor.universityId } },
    select: userSelect,
  });
  if (!row) throw new AppError('NOT_FOUND', 'Kullanıcı bulunamadı.', 404);
  return toDTO(row);
}

/** Loads the target with a row lock; 404 unless on the actor's campus. */
async function lockTarget(tx: Prisma.TransactionClient, actor: Actor, userId: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT u."id" FROM "User" u
    JOIN "Profile" p ON p."userId" = u."id"
    WHERE u."id" = ${userId} AND p."universityId" = ${actor.universityId}
    FOR UPDATE OF u
  `;
  if (locked.length !== 1) throw new AppError('NOT_FOUND', 'Kullanıcı bulunamadı.', 404);
  return tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, role: true, banned: true, bannedUntil: true },
  });
}

function assertMayActOn(actor: Actor, target: { id: string; role: UserRoleValue }) {
  if (actor.userId === target.id) throw new AppError('FORBIDDEN', 'Kendi hesabın üzerinde bu işlemi yapamazsın.', 403);
  if (!canActOnUser({ id: actor.userId, role: actor.role }, target)) {
    throw new AppError('FORBIDDEN', 'Eşit veya daha yüksek yetkili bir hesaba işlem yapamazsın.', 403);
  }
}

export async function banUser(actor: Actor, userId: string, input: unknown) {
  assertModerator(actor);
  const { reason, durationDays } = banUserSchema.parse(input);
  if (!canBanForDuration(actor.role, durationDays)) {
    throw new AppError(
      'FORBIDDEN',
      durationDays === null ? 'Süresiz yasağı yalnızca yönetici verebilir.' : 'Moderatörler en fazla 7 günlük yasak verebilir.',
      403,
    );
  }
  return db.$transaction(async (tx) => {
    const target = await lockTarget(tx, actor, userId);
    assertMayActOn(actor, target);
    if (isBanActive(target)) throw new AppError('ALREADY_BANNED', 'Kullanıcı zaten yasaklı.', 409);
    const bannedUntil = banExpiry(durationDays);
    await tx.user.update({ where: { id: userId }, data: { banned: true, bannedUntil, bannedReason: reason } });
    // No valid cookie may outlive the ban: sessions are deleted, new sign-ins are refused by the auth hook.
    const sessions = await tx.session.deleteMany({ where: { userId } });
    await tx.moderationAction.create({ data: { moderatorId: actor.userId, action: 'BAN_USER', reason } });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'BAN_USER',
      targetType: 'USER',
      targetId: userId,
      reason,
      meta: { durationDays, until: bannedUntil?.toISOString() ?? null, sessionsRevoked: sessions.count },
    });
    return { id: userId, banned: true, bannedUntil: bannedUntil?.toISOString() ?? null };
  });
}

export async function unbanUser(actor: Actor, userId: string, input: unknown) {
  assertModerator(actor);
  const { reason } = unbanUserSchema.parse(input);
  return db.$transaction(async (tx) => {
    const target = await lockTarget(tx, actor, userId);
    assertMayActOn(actor, target);
    if (!target.banned) throw new AppError('NOT_BANNED', 'Kullanıcı yasaklı değil.', 409);
    if (actor.role !== 'ADMIN' && target.bannedUntil === null) {
      throw new AppError('FORBIDDEN', 'Süresiz yasağı yalnızca yönetici kaldırabilir.', 403);
    }
    await tx.user.update({ where: { id: userId }, data: { banned: false, bannedUntil: null, bannedReason: null } });
    await tx.moderationAction.create({ data: { moderatorId: actor.userId, action: 'UNBAN_USER', reason } });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'UNBAN_USER',
      targetType: 'USER',
      targetId: userId,
      reason,
      meta: { previousUntil: target.bannedUntil?.toISOString() ?? null },
    });
    return { id: userId, banned: false, bannedUntil: null };
  });
}

/** Sends a SYSTEM notification. The message text is delivered to the member but not copied into the audit log. */
export async function warnUser(actor: Actor, userId: string, input: unknown) {
  assertModerator(actor);
  const { message, reason } = warnUserSchema.parse(input);
  return db.$transaction(async (tx) => {
    const target = await lockTarget(tx, actor, userId);
    assertMayActOn(actor, target);
    await createNotification(tx, {
      userId,
      type: 'SYSTEM',
      title: 'Moderasyon uyarısı',
      body: message,
      href: '/bildirimler',
    });
    await tx.moderationAction.create({ data: { moderatorId: actor.userId, action: 'WARN_USER', reason: reason ?? message } });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'WARN_USER',
      targetType: 'USER',
      targetId: userId,
      reason: reason ?? 'Uyarı gönderildi.',
      meta: {},
    });
    return { id: userId, warned: true as const };
  });
}

/**
 * ADMIN only. Cannot change your own role; cannot leave the campus without an ADMIN. Handing out ADMIN
 * itself is allowed here too so two administrators can exist; the first one comes from the operator CLI.
 */
export async function changeUserRole(actor: Actor, userId: string, input: unknown) {
  assertAdmin(actor);
  const { role, reason } = changeRoleSchema.parse(input);
  if (userId === actor.userId) throw new AppError('FORBIDDEN', 'Kendi rolünü değiştiremezsin.', 403);
  return db.$transaction(async (tx) => {
    const target = await lockTarget(tx, actor, userId);
    if (target.role === role) throw new AppError('NO_CHANGE', 'Kullanıcı zaten bu role sahip.', 409);
    if (target.role === 'ADMIN') {
      // Lock every admin row of the campus, then make sure someone other than the target stays admin.
      const admins = await tx.$queryRaw<{ id: string }[]>`
        SELECT u."id" FROM "User" u JOIN "Profile" p ON p."userId" = u."id"
        WHERE u."role" = 'ADMIN' AND p."universityId" = ${actor.universityId}
        FOR UPDATE OF u
      `;
      if (!admins.some((admin) => admin.id !== userId)) {
        throw new AppError('LAST_ADMIN', 'Son yöneticinin rolü kaldırılamaz.', 409);
      }
    }
    await tx.user.update({ where: { id: userId }, data: { role } });
    await tx.moderationAction.create({ data: { moderatorId: actor.userId, action: 'CHANGE_ROLE', reason } });
    await writeAudit(tx, {
      universityId: actor.universityId,
      actorId: actor.userId,
      action: 'CHANGE_ROLE',
      targetType: 'USER',
      targetId: userId,
      reason,
      meta: { from: target.role, to: role },
    });
    return { id: userId, role };
  });
}

