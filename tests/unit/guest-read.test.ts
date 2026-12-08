import { beforeEach, describe, expect, it, vi } from 'vitest';

const enforce = vi.fn();
const viewer = vi.fn();
vi.mock('@/lib/rate-limit', async (original) => ({
  ...(await original<typeof import('@/lib/rate-limit')>()),
  enforceRateLimit: enforce,
}));
vi.mock('@/lib/viewer', async (original) => ({
  ...(await original<typeof import('@/lib/viewer')>()),
  getOptionalViewer: viewer,
}));
vi.mock('@/features/auth/limits', () => ({ clientRateIdentity: () => '203.0.113.5' }));

const { requireReadViewer } = await import('@/features/listings/guest-read');
const { RATE_LIMITS } = await import('@/lib/rate-limit');

describe('requireReadViewer', () => {
  beforeEach(() => vi.clearAllMocks());

  it('charges guests per client IP', async () => {
    viewer.mockResolvedValue({ guest: true, universityId: 'u', userId: null, role: 'GUEST' });
    await requireReadViewer(new Request('http://x/api/listings'));
    expect(enforce).toHaveBeenCalledWith(RATE_LIMITS.guestRead, 'ip:203.0.113.5');
  });

  it('does not limit members', async () => {
    viewer.mockResolvedValue({ id: 'm', userId: 'm', universityId: 'u', role: 'USER', displayName: 'M' });
    await requireReadViewer(new Request('http://x/api/listings'));
    expect(enforce).not.toHaveBeenCalled();
  });

  it('answers 404 without any campus', async () => {
    viewer.mockResolvedValue(null);
    await expect(requireReadViewer(new Request('http://x/api/listings'))).rejects.toMatchObject({ status: 404 });
  });

  it('guest read quotas are sane', () => {
    expect(RATE_LIMITS.guestRead).toMatchObject({ limit: 120, windowSeconds: 60 });
    expect(RATE_LIMITS.guestImage.limit).toBeGreaterThan(RATE_LIMITS.guestRead.limit);
  });
});
