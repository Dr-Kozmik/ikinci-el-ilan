import { api } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { getProfilePhoto } from '@/features/profiles/photos';
export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const photo = await getProfilePhoto(await requireActor(request.headers), (await context.params).id, new URL(request.url).searchParams.get('v'));
    return new Response(photo.body, { headers: { 'Content-Type': photo.mimeType, 'Content-Length': String(photo.sizeBytes), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  });
}
