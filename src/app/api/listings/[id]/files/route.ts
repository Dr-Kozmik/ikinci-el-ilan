import {
  LISTING_FILE_REQUEST_OVERHEAD_BYTES,
  LISTING_FILE_TOO_LARGE_MESSAGE,
  MAX_LISTING_FILE_BYTES,
} from '@/features/listings/file-validation';
import { uploadListingFile } from '@/features/listings/files';
import { AppError } from '@/lib/errors';
import { api, checkOrigin, limitedFormData } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const form = await limitedFormData(
      request,
      MAX_LISTING_FILE_BYTES + LISTING_FILE_REQUEST_OVERHEAD_BYTES,
      LISTING_FILE_TOO_LARGE_MESSAGE,
      'FILE_TOO_LARGE',
    );
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new AppError('FILE_REQUIRED', 'Bir dosya seç.', 400);
    return uploadListingFile(
      actor,
      (await context.params).id,
      file,
      file instanceof File ? file.name : undefined,
    );
  });
}
