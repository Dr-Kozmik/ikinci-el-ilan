import { ZodError } from 'zod';
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); this.name = 'AppError'; }
}
export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    const retryAfter = (error as AppError & { retryAfterSeconds?: unknown }).retryAfterSeconds;
    const headers: Record<string, string> = typeof retryAfter === 'number' && retryAfter > 0 ? { 'Retry-After': String(Math.ceil(retryAfter)) } : {};
    return Response.json({code:error.code,message:error.message},{status:error.status,headers});
  }
  if (error instanceof ZodError) return Response.json({code:'VALIDATION_ERROR',message:'Lütfen alanları kontrol et.',fieldErrors:error.flatten().fieldErrors},{status:400});
  console.error(JSON.stringify({level:'error',event:'request_failed',kind:error instanceof Error ? error.name : 'Unknown'}));
  return Response.json({code:'INTERNAL_ERROR',message:'İşlem tamamlanamadı. Lütfen tekrar dene.'},{status:500});
}
export function assert(condition: unknown, code: string, message: string, status = 400): asserts condition {
  if (!condition) throw new AppError(code,message,status);
}
