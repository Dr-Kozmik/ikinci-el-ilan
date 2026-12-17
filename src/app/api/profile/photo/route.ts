import { api, checkOrigin, limitedFormData } from '@/lib/http';
import { requireActor } from '@/lib/permissions';
import { AppError } from '@/lib/errors';
import { uploadProfilePhoto, deleteProfilePhoto } from '@/features/profiles/photos';
import { maxListingImageBytes, listingImageRequestOverheadBytes, listingImageTooLargeMessage } from '@/features/listings/contracts';
export function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    const actor = await requireActor(request.headers);
    const form = await limitedFormData(request, maxListingImageBytes + listingImageRequestOverheadBytes, listingImageTooLargeMessage, 'IMAGE_TOO_LARGE');
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new AppError('FILE_REQUIRED', 'Fotoğraf seç.', 400);
    return uploadProfilePhoto(actor, file);
  });
}
export function DELETE(request: Request) {
  return api(async () => { checkOrigin(request); return deleteProfilePhoto(await requireActor(request.headers)); });
}
