import { ZodError } from 'zod';

const DEFAULT_VALIDATION_MESSAGE = 'Lütfen alanları kontrol et.';

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
    this.name = 'AppError';
  }
}

export function firstZodErrorMessage(error: ZodError): string {
  const { fieldErrors, formErrors } = error.flatten();
  for (const messages of Object.values(fieldErrors)) {
    if (!Array.isArray(messages)) continue;
    const first = messages.find((msg): msg is string => typeof msg === 'string' && msg.trim().length > 0);
    if (first) return first;
  }
  const firstFormError = formErrors.find((msg) => typeof msg === 'string' && msg.trim().length > 0);
  return firstFormError ?? DEFAULT_VALIDATION_MESSAGE;
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    const retryAfter = (error as AppError & { retryAfterSeconds?: unknown }).retryAfterSeconds;
    const headers: Record<string, string> =
      typeof retryAfter === 'number' && retryAfter > 0 ? { 'Retry-After': String(Math.ceil(retryAfter)) } : {};
    return Response.json({ code: error.code, message: error.message }, { status: error.status, headers });
  }
  if (error instanceof ZodError) {
    const flattened = error.flatten();
    return Response.json(
      {
        code: 'VALIDATION_ERROR',
        message: firstZodErrorMessage(error),
        fieldErrors: flattened.fieldErrors,
      },
      { status: 400 },
    );
  }
  console.error(JSON.stringify({ level: 'error', event: 'request_failed', kind: error instanceof Error ? error.name : 'Unknown' }));
  return Response.json({ code: 'INTERNAL_ERROR', message: 'İşlem tamamlanamadı. Lütfen tekrar dene.' }, { status: 500 });
}

export function assert(condition: unknown, code: string, message: string, status = 400): asserts condition {
  if (!condition) throw new AppError(code, message, status);
}
