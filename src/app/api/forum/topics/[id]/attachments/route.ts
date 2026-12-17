import { uploadTopicAttachment } from '@/features/forum/attachments';
import { FORUM_ATTACHMENT_LIMITS } from '@/features/forum/contracts';
import { AppError } from '@/lib/errors';
import { api, checkOrigin, limitedFormData } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const form = await limitedFormData(
      request,
      FORUM_ATTACHMENT_LIMITS.maxBytes + FORUM_ATTACHMENT_LIMITS.requestOverheadBytes,
      FORUM_ATTACHMENT_LIMITS.tooLargeMessage,
      'FILE_TOO_LARGE',
    );
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new AppError('FILE_REQUIRED', 'Bir dosya seç.', 400);
    return uploadTopicAttachment(actor, (await context.params).id, file, file instanceof File ? file.name : undefined);
  });
}
