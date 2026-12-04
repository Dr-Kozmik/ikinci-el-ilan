import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { allocateUserEventSequences, db } from '@/lib/db';
import type { Actor } from '@/lib/permissions';
import {
  eventCursorSchema,
  listEventsQuerySchema,
  userEventTypeSchema,
  type AnyUserEventDTO,
  type EventPageDTO,
  type ListEventsQueryInput,
  type UserEventPayloadMap,
  type UserEventType,
} from './contracts';

export type PendingUserEvent<T extends UserEventType = UserEventType> = {
  userId: string;
  type: T;
  payload: UserEventPayloadMap[T];
};

/**
 * Appends one or more UserEvent rows atomically inside the caller's transaction.
 * Locks all affected users' UserEventCounter rows in deterministic ascending userId
 * order first to prevent deadlocks across concurrent transactions, then allocates
 * additional sequential numbers for users receiving multiple events in one batch.
 */
export async function appendUserEvents(
  tx: Prisma.TransactionClient,
  events: readonly PendingUserEvent[],
): Promise<void> {
  if (events.length === 0) return;

  const uniqueUserIds = [...new Set(events.map((event) => event.userId))].sort();
  const initialSeqs = await allocateUserEventSequences(tx, uniqueUserIds);
  const consumedFirst = new Set<string>();
  const rows: Prisma.UserEventCreateManyInput[] = [];

  for (const event of events) {
    let seq: bigint;
    if (!consumedFirst.has(event.userId)) {
      consumedFirst.add(event.userId);
      const allocated = initialSeqs.get(event.userId);
      if (allocated === undefined) {
        throw new Error(`Missing initial sequence allocation for user ${event.userId}`);
      }
      seq = allocated;
    } else {
      const nextMap = await allocateUserEventSequences(tx, [event.userId]);
      const allocated = nextMap.get(event.userId);
      if (allocated === undefined) {
        throw new Error(`Missing subsequent sequence allocation for user ${event.userId}`);
      }
      seq = allocated;
    }

    rows.push({
      userId: event.userId,
      seq,
      type: event.type,
      payload: event.payload as unknown as Prisma.InputJsonValue,
    });
  }

  await tx.userEvent.createMany({ data: rows });
}

export async function getLatestUserEventSeq(userId: string): Promise<string> {
  const counter = await db.userEventCounter.findUnique({
    where: { userId },
    select: { lastSeq: true },
  });
  return (counter?.lastSeq ?? 0n).toString();
}

export function parseEventCursor(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw.trim() === '') return '0';
  return eventCursorSchema.parse(raw);
}

export async function listUserEvents(
  actor: Actor,
  input: ListEventsQueryInput = {},
): Promise<EventPageDTO> {
  const parsed = listEventsQuerySchema.parse(input);
  const rawAfter = parsed.after ?? parsed.cursor ?? '0';
  const afterSeq = BigInt(rawAfter);

  const counter = await db.userEventCounter.findUnique({
    where: { userId: actor.userId },
    select: { lastSeq: true },
  });
  const currentLastSeq = counter?.lastSeq ?? 0n;

  if (afterSeq > currentLastSeq) {
    return {
      items: [],
      lastSeq: currentLastSeq.toString(),
      reset: true,
    };
  }

  if (afterSeq === currentLastSeq) {
    return {
      items: [],
      lastSeq: currentLastSeq.toString(),
      reset: false,
    };
  }

  const rows = await db.userEvent.findMany({
    where: {
      userId: actor.userId,
      seq: { gt: afterSeq },
    },
    orderBy: { seq: 'asc' },
    take: parsed.limit,
    select: {
      id: true,
      seq: true,
      type: true,
      payload: true,
      createdAt: true,
    },
  });

  const items: AnyUserEventDTO[] = [];
  let maxReturnedSeq = afterSeq;

  for (const row of rows) {
    if (row.seq > maxReturnedSeq) maxReturnedSeq = row.seq;
    const typeResult = userEventTypeSchema.safeParse(row.type);
    if (!typeResult.success) continue;
    items.push({
      id: row.id,
      seq: row.seq.toString(),
      type: typeResult.data,
      payload: row.payload as unknown as AnyUserEventDTO['payload'],
      createdAt: row.createdAt.toISOString(),
    } as AnyUserEventDTO);
  }

  return {
    items,
    lastSeq: maxReturnedSeq.toString(),
    reset: false,
  };
}
