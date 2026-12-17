import 'server-only';
import sharp from 'sharp';
import { AppError, assert } from '@/lib/errors';
import { listingImageTooLargeMessage, maxListingImageBytes } from './contracts';

const maxInputDimension = 6000;
const maxInputPixels = 24_000_000;
const maxOutputDimension = 1920;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function imageFormat(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.subarray(0, pngSignature.length).equals(pngSignature)) return 'png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
}

export async function prepareListingImage(
  file: Blob,
  options: { maxBytes?: number; tooLargeMessage?: string } = {},
) {
  assert(file instanceof Blob && file.size > 0, 'IMAGE_REQUIRED', 'Bir fotoğraf seç.');
  assert(
    file.size <= (options.maxBytes ?? maxListingImageBytes),
    'IMAGE_TOO_LARGE',
    options.tooLargeMessage ?? listingImageTooLargeMessage,
    413,
  );
  const input = Buffer.from(await file.arrayBuffer());
  const format = imageFormat(input);
  assert(format, 'IMAGE_TYPE_UNSUPPORTED', 'JPEG, PNG veya WebP fotoğraf seç.', 415);

  try {
    const image = sharp(input, { limitInputPixels: maxInputPixels, failOn: 'warning' });
    const metadata = await image.metadata();
    assert(metadata.format === format, 'INVALID_IMAGE', 'Fotoğraf okunamadı.', 422);
    assert((metadata.pages ?? 1) === 1, 'IMAGE_ANIMATED', 'Hareketli fotoğraflar yüklenemez.', 422);
    assert(
      metadata.width && metadata.height
        && metadata.width <= maxInputDimension && metadata.height <= maxInputDimension,
      'IMAGE_DIMENSIONS', 'Fotoğrafın genişliği ve yüksekliği en fazla 6000 piksel olabilir.', 422,
    );

    // Re-encoding drops input metadata, including EXIF and GPS tags.
    const bytes = await image.autoOrient()
      .resize({ width: maxOutputDimension, height: maxOutputDimension, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    assert(bytes.byteLength <= maxListingImageBytes, 'IMAGE_TOO_LARGE', listingImageTooLargeMessage, 413);
    return { bytes, mimeType: 'image/webp', sizeBytes: bytes.byteLength };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('INVALID_IMAGE', 'Fotoğraf okunamadı veya boyut sınırlarını aşıyor.', 422);
  }
}
