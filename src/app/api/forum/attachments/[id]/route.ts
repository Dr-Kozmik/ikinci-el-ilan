import { readForumAttachment } from '@/features/forum/attachments';
import { requireForumViewer } from '@/features/forum/access';
import { contentDispositionAttachment, contentDispositionInline } from '@/features/listings/file-validation';
import { api } from '@/lib/http';

export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const viewer = await requireForumViewer(request.headers);
    const file = await readForumAttachment(viewer, (await context.params).id);
    const download = new URL(request.url).searchParams.get('download') === '1';
    const inline = file.kind === 'IMAGE' && !download;
    return new Response(file.body, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': inline
          ? contentDispositionInline(file.originalName)
          : contentDispositionAttachment(file.originalName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  });
}
