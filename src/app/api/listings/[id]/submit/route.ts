import { publishListing } from '@/features/listings/service';
import { AppError } from '@/lib/errors';
import { api, checkOrigin, jsonBody } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

async function optionalSubmitBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes('application/json')) {
    if (!request.body || request.headers.get('content-length') === '0') return undefined;
    return jsonBody(request);
  }
  const text = await request.text();
  if (!text.trim()) return undefined;
  throw new AppError('CONTENT_TYPE', 'JSON veri bekleniyor.', 415);
}

export function POST(r: Request, c: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(r);
    const actor = await requireActor(r.headers);
    const body = await optionalSubmitBody(r);
    return publishListing(actor, (await c.params).id, body);
  });
}
