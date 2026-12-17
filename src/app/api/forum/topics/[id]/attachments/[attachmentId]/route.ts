import { deleteTopicAttachment } from '@/features/forum/attachments';
import { api, checkOrigin } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function DELETE(request: Request, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const params = await context.params;
    return deleteTopicAttachment(actor, params.id, params.attachmentId);
  });
}
