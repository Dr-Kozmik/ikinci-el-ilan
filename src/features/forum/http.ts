import 'server-only';
import { AppError } from '@/lib/errors';
import { api } from '@/lib/http';

/** Like `api`, plus a `Retry-After` header on 429 answers of the rate limiter. */
export async function forumApi(work: () => Promise<unknown>): Promise<Response> {
  let retryAfter: number | undefined;
  const response = await api(async () => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AppError && error.status === 429) {
        const seconds = (error as AppError & { retryAfterSeconds?: unknown }).retryAfterSeconds;
        if (typeof seconds === 'number') retryAfter = seconds;
      }
      throw error;
    }
  });
  if (retryAfter !== undefined) response.headers.set('Retry-After', String(retryAfter));
  return response;
}
