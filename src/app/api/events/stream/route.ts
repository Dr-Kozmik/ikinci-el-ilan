import { listUserEvents, parseEventCursor } from '@/features/events/service';
import { createStreamAuthGuard } from '@/features/events/stream-guard';
import { api } from '@/lib/http';
import { getOptionalActor, requireActor } from '@/lib/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLL_INTERVAL_MS = 2000;
const DRAIN_INTERVAL_MS = 50;
const HEARTBEAT_INTERVAL_MS = 20000;
const REPLAY_LIMIT = 200;

function encodeSseFrame(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor(request.headers);
    const url = new URL(request.url);
    const headerLastId = request.headers.get('last-event-id');
    const queryAfter = url.searchParams.get('after') ?? url.searchParams.get('cursor');
    let cursor = parseEventCursor(
      headerLastId && headerLastId.trim().length > 0 ? headerLastId : queryAfter,
    );

    // Re-verify the member while the stream lives so a ban or revoked session closes it (F-04).
    const guard = createStreamAuthGuard({
      verify: async () => {
        const current = await getOptionalActor(request.headers);
        return current !== null && current.userId === actor.userId;
      },
    });

    let closed = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
    let onAbort: (() => void) | undefined;

    const cleanup = () => {
      closed = true;
      if (pollTimer !== undefined) {
        clearTimeout(pollTimer);
        pollTimer = undefined;
      }
      if (heartbeatTimer !== undefined) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }
      if (onAbort) {
        request.signal.removeEventListener('abort', onAbort);
        onAbort = undefined;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const safeEnqueue = (frame: string): boolean => {
          if (closed) return false;
          try {
            controller.enqueue(encodeSseFrame(frame));
            return true;
          } catch {
            cleanup();
            return false;
          }
        };

        const safeClose = () => {
          if (closed) return;
          cleanup();
          try {
            controller.close();
          } catch {
            // Stream controller already closed.
          }
        };

        onAbort = () => safeClose();
        if (request.signal.aborted) {
          safeClose();
          return;
        }
        request.signal.addEventListener('abort', onAbort, { once: true });

        if (!safeEnqueue('retry: 3000\n\n')) return;

        heartbeatTimer = setInterval(() => {
          safeEnqueue(`: heartbeat ${Date.now()}\n\n`);
        }, HEARTBEAT_INTERVAL_MS);

        const poll = async () => {
          if (closed || request.signal.aborted) {
            safeClose();
            return;
          }

          try {
            if (!(await guard.stillAllowed())) {
              safeClose();
              return;
            }
            const page = await listUserEvents(actor, { after: cursor, limit: REPLAY_LIMIT });
            if (closed || request.signal.aborted) {
              safeClose();
              return;
            }

            if (page.reset) {
              cursor = page.lastSeq;
              if (
                !safeEnqueue(
                  `event: reset\ndata: ${JSON.stringify({ lastSeq: page.lastSeq })}\n\n`,
                )
              ) {
                return;
              }
            } else {
              for (const event of page.items) {
                cursor = event.seq;
                const frame = `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
                if (!safeEnqueue(frame)) return;
              }
            }

            const nextDelay =
              !page.reset && page.items.length === REPLAY_LIMIT
                ? DRAIN_INTERVAL_MS
                : POLL_INTERVAL_MS;
            if (!closed && !request.signal.aborted) {
              pollTimer = setTimeout(() => {
                void poll();
              }, nextDelay);
            }
          } catch (error) {
            console.error(
              JSON.stringify({
                level: 'error',
                event: 'sse_poll_failed',
                kind: error instanceof Error ? error.name : 'Unknown',
              }),
            );
            safeClose();
          }
        };

        void poll();
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });
}
