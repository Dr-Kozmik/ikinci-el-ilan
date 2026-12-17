import { contentDispositionAttachment } from '@/features/listings/file-validation';
import { deleteListingFile, downloadListingFile } from '@/features/listings/files';
import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function GET(
  request: Request,
  context: { params: Promise<{ id: string; fileId: string }> },
) {
  return api(async () => {
    const actor = await requireActor(request.headers);
    const params = await context.params;
    const result = await downloadListingFile(actor, params.id, params.fileId);
    return new Response(result.body, {
      headers: {
        'Content-Type': result.mimeType,
        'Content-Length': String(result.sizeBytes),
        'Content-Disposition': contentDispositionAttachment(result.originalName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  });
}

export function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; fileId: string }> },
) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const params = await context.params;
    await deleteListingFile(actor, params.id, params.fileId);
    return { ok: true };
  });
}
