import { expect, type BrowserContext, type Page } from '@playwright/test';
import { E2E_BASE_URL } from './env';
import { signInSynthetic } from './session';

const ORIGIN = E2E_BASE_URL;

export type ModerationTarget = 'LISTING' | 'FORUM_TOPIC';

/**
 * Signs in a synthetic E2E staff account (ADMIN by default) straight into the isolated *_e2e database.
 * Keeps every test independent of seeded demo account state and avoids SELF_MODERATION collisions.
 */
export async function signInStaff(
  context: BrowserContext,
  options: { displayName?: string; role?: 'MODERATOR' | 'ADMIN' } = {},
) {
  return signInSynthetic(context, {
    displayName: options.displayName ?? 'E2E Yönetici',
    role: options.role ?? 'ADMIN',
  });
}

export async function waitForSubmissionDetailUrl(adminPage: Page): Promise<string> {
  await adminPage.waitForURL(
    (url) => {
      const match = /^\/yonetim\/onay\/([^/]+)$/.exec(url.pathname);
      return Boolean(match && match[1] !== 'ilanlar' && match[1] !== 'forum');
    },
    { timeout: 15_000 },
  );
  const submissionId = new URL(adminPage.url()).pathname.split('/').pop()!;
  expect(submissionId).toBeTruthy();
  expect(['ilanlar', 'forum']).not.toContain(submissionId);
  return submissionId;
}

/**
 * Approves a pending listing or forum-topic submission through the real admin UI (/yonetim/onay/...).
 */
export async function approveSubmissionViaUi(
  adminPage: Page,
  options: { target: ModerationTarget; title: string },
): Promise<{ submissionId: string }> {
  const queuePath = options.target === 'LISTING' ? '/yonetim/onay/ilanlar' : '/yonetim/onay/forum';
  await adminPage.goto(`${queuePath}?q=${encodeURIComponent(options.title)}`);
  await expect(
    adminPage.getByRole('heading', {
      level: 1,
      name: options.target === 'LISTING' ? 'İlan onayları' : 'Forum onayları',
    }),
  ).toBeVisible();

  const card = adminPage.locator('li.adm-queue-card', { hasText: options.title }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('link', { name: 'İncele' }).click();

  const submissionId = await waitForSubmissionDetailUrl(adminPage);

  await adminPage.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(adminPage.getByRole('heading', { name: 'Karar kaydedildi' })).toBeVisible({ timeout: 15_000 });
  await expect(adminPage.getByRole('main').getByRole('status').filter({ hasText: /onaylandı/i })).toBeVisible();

  return { submissionId };
}

/**
 * Approves the pending moderation submission for a listing or forum topic through the admin API.
 * Use in non-moderation E2E specs (e.g. realtime/responsive setup) where the approval UI itself is not under test.
 */
export async function approveTargetViaAdminApi(
  adminContext: BrowserContext,
  options: { target: ModerationTarget; targetId: string },
): Promise<{ submissionId: string }> {
  const queueRes = await adminContext.request.get(
    `/api/admin/moderation/queue?target=${options.target}&decision=PENDING&limit=100`,
  );
  expect(queueRes.status()).toBe(200);
  const queue = (await queueRes.json()) as {
    items: { id: string; targetId: string; revision: number }[];
  };
  const match = queue.items.find((item) => item.targetId === options.targetId);
  expect(match, `No pending moderation submission found for ${options.target}:${options.targetId}`).toBeTruthy();

  const approveRes = await adminContext.request.post(
    `/api/admin/moderation/submissions/${encodeURIComponent(match!.id)}/approve`,
    {
      headers: { Origin: ORIGIN },
      data: { expectedRevision: match!.revision },
    },
  );
  expect(approveRes.status()).toBe(200);
  return { submissionId: match!.id };
}
