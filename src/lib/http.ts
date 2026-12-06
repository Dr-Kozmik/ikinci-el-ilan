import 'server-only';
import { AppError, errorResponse } from './errors';
export async function api(work: () => Promise<unknown>): Promise<Response> {
  try { const result = await work(); return result instanceof Response ? result : Response.json(result,{headers:{'Cache-Control':'no-store'}}); }
  catch(error) { return errorResponse(error); }
}
export function checkOrigin(request: Request): void {
  if (['GET','HEAD','OPTIONS'].includes(request.method)) return;
  const origin=request.headers.get('origin');
  const expected=new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3000').origin;
  if (!origin || origin !== expected) throw new AppError('INVALID_ORIGIN','Bu isteğe izin verilmiyor.',403);
}
export async function jsonBody(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new AppError('CONTENT_TYPE','JSON veri bekleniyor.',415);
  const text=await request.text();
  if (text.length>32768) throw new AppError('BODY_TOO_LARGE','İstek çok büyük.',413);
  try { return JSON.parse(text) as unknown; } catch { throw new AppError('INVALID_JSON','Geçersiz JSON.',400); }
}

/**
 * Reads a request body while counting bytes, so a missing or lying `Content-Length` (chunked uploads)
 * cannot make the server buffer an unbounded body (docs/AUDIT-2026-12.md F-03). The stream is cancelled
 * as soon as `maxBytes` is exceeded.
 */
export async function readBodyLimited(request: Request, maxBytes: number, tooLargeMessage: string, tooLargeCode = 'BODY_TOO_LARGE'): Promise<Buffer> {
  const tooLarge = () => new AppError(tooLargeCode, tooLargeMessage, 413);
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await request.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

/** `multipart/form-data` body with a hard byte limit that does not depend on request headers. */
export async function limitedFormData(request: Request, maxBytes: number, tooLargeMessage: string, tooLargeCode?: string): Promise<FormData> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    throw new AppError('CONTENT_TYPE', 'Form verisi bekleniyor.', 415);
  }
  const bytes = await readBodyLimited(request, maxBytes, tooLargeMessage, tooLargeCode);
  try {
    return await new Request(request.url, { method: 'POST', headers: { 'content-type': contentType }, body: new Blob([new Uint8Array(bytes)]) }).formData();
  } catch {
    throw new AppError('INVALID_FORM', 'Geçersiz form verisi.', 400);
  }
}
