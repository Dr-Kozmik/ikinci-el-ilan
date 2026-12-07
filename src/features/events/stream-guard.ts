/**
 * Keeps a long-lived SSE stream honest about who is on the other end (docs/AUDIT-2026-12.md F-04).
 * The stream is opened once with a verified actor; without re-checks a user who is banned (or whose
 * session is revoked) afterwards would keep receiving events. The route calls `stillAllowed()` on every
 * poll; the identity is re-verified at most once per `intervalMs`, so a ban closes the stream within
 * roughly `intervalMs` plus one poll interval, comfortably inside the 60 s contract.
 */
export const STREAM_REVERIFY_INTERVAL_MS = 30_000;

export type StreamAuthGuard = { stillAllowed(): Promise<boolean> };

export function createStreamAuthGuard(options: {
  /** Resolves true while the same verified member may keep the stream. Rejections count as "no". */
  verify: () => Promise<boolean>;
  intervalMs?: number;
  now?: () => number;
}): StreamAuthGuard {
  const intervalMs = options.intervalMs ?? STREAM_REVERIFY_INTERVAL_MS;
  const now = options.now ?? Date.now;
  let lastCheckedAt = now();
  let denied = false;
  return {
    async stillAllowed() {
      if (denied) return false;
      if (now() - lastCheckedAt < intervalMs) return true;
      lastCheckedAt = now();
      try {
        denied = !(await options.verify());
      } catch {
        // Fail closed: the client reconnects and the normal 401/403 path takes over.
        denied = true;
      }
      return !denied;
    },
  };
}
