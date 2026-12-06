import { describe, expect, it } from 'vitest';
import { createStreamAuthGuard, STREAM_REVERIFY_INTERVAL_MS } from '@/features/events/stream-guard';

describe('SSE auth guard (F-04)', () => {
  it('re-verifies on the interval and closes for a banned user within 60 s', async () => {
    let clock = 0;
    let banned = false;
    let checks = 0;
    const guard = createStreamAuthGuard({ now: () => clock, verify: async () => { checks += 1; return !banned; } });
    expect(await guard.stillAllowed()).toBe(true);
    clock += 10_000;
    banned = true;
    expect(await guard.stillAllowed()).toBe(true); // not due yet
    expect(checks).toBe(0);
    let closedAt = -1;
    for (clock = 10_000; clock <= 60_000; clock += 2_000) { // the route polls every 2 s
      if (!(await guard.stillAllowed())) { closedAt = clock; break; }
    }
    expect(closedAt).toBeGreaterThan(0);
    expect(closedAt).toBeLessThanOrEqual(60_000);
    expect(STREAM_REVERIFY_INTERVAL_MS).toBeLessThanOrEqual(30_000);
    expect(await guard.stillAllowed()).toBe(false); // stays closed
  });

  it('fails closed when verification throws', async () => {
    let clock = 0;
    const guard = createStreamAuthGuard({ now: () => clock, intervalMs: 1000, verify: async () => { throw new Error('db down'); } });
    clock = 1000;
    expect(await guard.stillAllowed()).toBe(false);
  });
});
