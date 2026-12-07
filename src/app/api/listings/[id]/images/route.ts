import { listingImageRequestOverheadBytes, listingImageTooLargeMessage, maxListingImageBytes } from '@/features/listings/contracts';
import { uploadListingImage } from '@/features/listings/images';
import { AppError } from '@/lib/errors';
import { api, checkOrigin, limitedFormData } from '@/lib/http';
import { requireActor } from '@/lib/permissions';

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    // The gate counts streamed bytes, so it also holds without (or with a false) Content-Length.
    const form = await limitedFormData(
      request,
      maxListingImageBytes + listingImageRequestOverheadBytes,
      listingImageTooLargeMessage,
      'IMAGE_TOO_LARGE',
    );
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new AppError('FILE_REQUIRED', 'Fotoğraf seç.', 400);
    return uploadListingImage(actor, (await context.params).id, file);
  });
}
