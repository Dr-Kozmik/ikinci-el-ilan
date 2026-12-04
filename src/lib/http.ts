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
