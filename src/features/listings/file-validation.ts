import { inflateRawSync } from 'node:zlib';
import { AppError } from '@/lib/errors';

export const MAX_LISTING_FILES = 5;
export const MAX_LISTING_FILE_BYTES = 20 * 1024 * 1024;
export const LISTING_FILE_REQUEST_OVERHEAD_BYTES = 256 * 1024;
export const LISTING_FILE_TOO_LARGE_MESSAGE = 'Dosya en fazla 20 MB olabilir.';
export const ALLOWED_LISTING_FILE_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.pptx',
  '.xlsx',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
] as const;
export const LISTING_FILE_ACCEPT =
  '.pdf,.docx,.pptx,.xlsx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type ListingFileKind = 'PDF' | 'DOCX' | 'PPTX' | 'XLSX' | 'TXT' | 'IMAGE';

export type ValidatedListingFile = {
  fileKind: ListingFileKind;
  mimeType: string;
  extension: string;
  safeFileName: string;
  sizeBytes: number;
};

const MAX_SAFE_FILENAME_LENGTH = 120;
const MAX_ZIP_ENTRIES = 5000;
const MAX_CONTENT_TYPES_BYTES = 512 * 1024;
const ZIP_EOCD_MIN_SIZE = 22;
const ZIP_EOCD_MAX_COMMENT = 65_535;
const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CD_SIGNATURE = 0x02014b50;
const ZIP_LOCAL_SIGNATURE = 0x04034b50;

const MACRO_EXTENSIONS = new Set(['.docm', '.pptm', '.xlsm', '.dotm', '.potm', '.xltm']);

const EXTENSION_SPECS = {
  '.pdf': {
    fileKind: 'PDF',
    canonicalMime: 'application/pdf',
    allowedMimes: new Set(['application/pdf']),
  },
  '.docx': {
    fileKind: 'DOCX',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedMimes: new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  },
  '.pptx': {
    fileKind: 'PPTX',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    allowedMimes: new Set(['application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  },
  '.xlsx': {
    fileKind: 'XLSX',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowedMimes: new Set(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  },
  '.txt': {
    fileKind: 'TXT',
    canonicalMime: 'text/plain',
    allowedMimes: new Set(['text/plain']),
  },
  '.jpg': {
    fileKind: 'IMAGE',
    canonicalMime: 'image/jpeg',
    allowedMimes: new Set(['image/jpeg']),
  },
  '.jpeg': {
    fileKind: 'IMAGE',
    canonicalMime: 'image/jpeg',
    allowedMimes: new Set(['image/jpeg']),
  },
  '.png': {
    fileKind: 'IMAGE',
    canonicalMime: 'image/png',
    allowedMimes: new Set(['image/png']),
  },
  '.webp': {
    fileKind: 'IMAGE',
    canonicalMime: 'image/webp',
    allowedMimes: new Set(['image/webp']),
  },
} as const satisfies Record<
  (typeof ALLOWED_LISTING_FILE_EXTENSIONS)[number],
  { fileKind: ListingFileKind; canonicalMime: string; allowedMimes: ReadonlySet<string> }
>;

type AllowedExtension = keyof typeof EXTENSION_SPECS;

const OOXML_EXPECTATIONS: Record<'.docx' | '.pptx' | '.xlsx', { contentType: string; dirPrefix: string }> = {
  '.docx': {
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
    dirPrefix: 'word/',
  },
  '.pptx': {
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
    dirPrefix: 'ppt/',
  },
  '.xlsx': {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    dirPrefix: 'xl/',
  },
};

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const; // PK\x03\x04
const ELF_MAGIC = [0x7f, 0x45, 0x4c, 0x46] as const; // \x7fELF
const MZ_MAGIC = [0x4d, 0x5a] as const; // MZ
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const; // RIFF
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const; // WEBP
const GIF87A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const; // GIF87a
const GIF89A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const; // GIF89a

function startsWithBytes(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.byteLength < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function isWebpBytes(bytes: Uint8Array): boolean {
  return startsWithBytes(bytes, RIFF_MAGIC, 0) && startsWithBytes(bytes, WEBP_MAGIC, 8);
}

function magicMismatchError(): AppError {
  return new AppError('FILE_MAGIC_MISMATCH', 'Dosya içeriği belirtilen türle uyuşmuyor.', 415);
}

function macroNotAllowedError(): AppError {
  return new AppError('FILE_MACRO_NOT_ALLOWED', 'Makro içeren Office dosyaları yüklenemez.', 415);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 10 ? Math.round(kb) : Number(kb.toFixed(1))} KB`;
  const mb = kb / 1024;
  return `${Number(mb.toFixed(mb >= 10 ? 1 : 2))} MB`;
}

export function sanitizeFileName(name: string): string {
  const withoutControls = name.replace(/[\x00-\x1f\x7f]/g, '');
  const lastSlash = Math.max(withoutControls.lastIndexOf('/'), withoutControls.lastIndexOf('\\'));
  let candidate = lastSlash >= 0 ? withoutControls.slice(lastSlash + 1) : withoutControls;

  candidate = candidate
    .replace(/[<>:"|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .trim();

  if (!candidate) return 'dosya';

  if (candidate.length > MAX_SAFE_FILENAME_LENGTH) {
    const dotIndex = candidate.lastIndexOf('.');
    if (dotIndex > 0 && dotIndex < candidate.length - 1) {
      const ext = candidate.slice(dotIndex);
      if (ext.length < MAX_SAFE_FILENAME_LENGTH) {
        const stemMax = MAX_SAFE_FILENAME_LENGTH - ext.length;
        const stem = candidate.slice(0, dotIndex).slice(0, stemMax).trimEnd();
        candidate = (stem || 'dosya'.slice(0, stemMax)) + ext;
      } else {
        candidate = candidate.slice(0, MAX_SAFE_FILENAME_LENGTH).trim();
      }
    } else {
      candidate = candidate.slice(0, MAX_SAFE_FILENAME_LENGTH).trim();
    }
  }

  return candidate || 'dosya';
}

function toAsciiFallback(name: string): string {
  const mapped = name
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;\r\n]/g, '_')
    .trim();
  return mapped || 'dosya';
}

function encodeRfc5987ValueChars(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function contentDispositionAttachment(fileName: string): string {
  const safe = sanitizeFileName(fileName);
  const ascii = toAsciiFallback(safe);
  const encoded = encodeRfc5987ValueChars(safe);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function contentDispositionInline(fileName: string): string {
  const safe = sanitizeFileName(fileName);
  const ascii = toAsciiFallback(safe);
  const encoded = encodeRfc5987ValueChars(safe);
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function extractExtension(safeFileName: string): string {
  const dotIndex = safeFileName.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === safeFileName.length - 1) return '';
  return safeFileName.slice(dotIndex).toLowerCase();
}

function isAllowedExtension(extension: string): extension is AllowedExtension {
  return Object.prototype.hasOwnProperty.call(EXTENSION_SPECS, extension);
}

function validateOoxmlBytes(bytes: Uint8Array, extension: '.docx' | '.pptx' | '.xlsx'): void {
  if (!startsWithBytes(bytes, ZIP_MAGIC)) {
    throw magicMismatchError();
  }
  if (bytes.byteLength < ZIP_EOCD_MIN_SIZE) {
    throw magicMismatchError();
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.byteLength - ZIP_EOCD_MIN_SIZE - ZIP_EOCD_MAX_COMMENT);
  let eocdOffset = -1;
  for (let pos = bytes.byteLength - ZIP_EOCD_MIN_SIZE; pos >= minOffset; pos -= 1) {
    if (view.getUint32(pos, true) === ZIP_EOCD_SIGNATURE) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + ZIP_EOCD_MIN_SIZE + commentLen === bytes.byteLength) {
        eocdOffset = pos;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw magicMismatchError();
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true);
  const cdStartDisk = view.getUint16(eocdOffset + 6, true);
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    diskNumber !== 0
    || cdStartDisk !== 0
    || totalEntries === 0
    || totalEntries === 0xffff
    || totalEntries > MAX_ZIP_ENTRIES
    || entriesOnDisk !== totalEntries
    || cdSize === 0xffffffff
    || cdOffset === 0xffffffff
    || cdOffset + cdSize > eocdOffset
  ) {
    throw magicMismatchError();
  }

  const expectation = OOXML_EXPECTATIONS[extension];
  const nameDecoder = new TextDecoder('utf-8');
  const cdEnd = cdOffset + cdSize;
  let offset = cdOffset;
  let hasExpectedDir = false;
  let contentTypesEntry: {
    compressionMethod: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
  } | null = null;

  for (let i = 0; i < totalEntries; i += 1) {
    if (offset + 46 > cdEnd || view.getUint32(offset, true) !== ZIP_CD_SIGNATURE) {
      throw magicMismatchError();
    }
    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nextOffset = offset + 46 + fileNameLength + extraLength + commentLength;
    if (nextOffset > cdEnd) {
      throw magicMismatchError();
    }

    const rawName = nameDecoder.decode(bytes.subarray(offset + 46, offset + 46 + fileNameLength));
    const normalizedName = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    const lowerName = normalizedName.toLowerCase();

    if (lowerName.includes('vbaproject')) {
      throw macroNotAllowedError();
    }
    if (lowerName.startsWith(expectation.dirPrefix)) {
      hasExpectedDir = true;
    }
    if (lowerName === '[content_types].xml') {
      if (contentTypesEntry) {
        throw magicMismatchError();
      }
      contentTypesEntry = {
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      };
    }

    offset = nextOffset;
  }

  if (!contentTypesEntry || !hasExpectedDir) {
    throw magicMismatchError();
  }
  if (contentTypesEntry.uncompressedSize > MAX_CONTENT_TYPES_BYTES) {
    throw magicMismatchError();
  }

  const localOffset = contentTypesEntry.localHeaderOffset;
  if (localOffset + 30 > cdOffset || view.getUint32(localOffset, true) !== ZIP_LOCAL_SIGNATURE) {
    throw magicMismatchError();
  }
  const localNameLen = view.getUint16(localOffset + 26, true);
  const localExtraLen = view.getUint16(localOffset + 28, true);
  const dataStart = localOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + contentTypesEntry.compressedSize;
  if (dataEnd > cdOffset) {
    throw magicMismatchError();
  }

  const compressedData = bytes.subarray(dataStart, dataEnd);
  let xmlBytes: Uint8Array;
  if (contentTypesEntry.compressionMethod === 0) {
    if (compressedData.byteLength > MAX_CONTENT_TYPES_BYTES) {
      throw magicMismatchError();
    }
    xmlBytes = compressedData;
  } else if (contentTypesEntry.compressionMethod === 8) {
    try {
      xmlBytes = inflateRawSync(compressedData, { maxOutputLength: MAX_CONTENT_TYPES_BYTES });
    } catch {
      throw magicMismatchError();
    }
  } else {
    throw magicMismatchError();
  }

  let xmlText: string;
  try {
    xmlText = new TextDecoder('utf-8', { fatal: true }).decode(xmlBytes);
  } catch {
    throw magicMismatchError();
  }

  const xmlLower = xmlText.toLowerCase();
  if (xmlLower.includes('macroenabled') || xmlLower.includes('vbaproject')) {
    throw macroNotAllowedError();
  }
  if (!xmlLower.includes(expectation.contentType.toLowerCase())) {
    throw magicMismatchError();
  }
}

function validateTxtBytes(bytes: Uint8Array): void {
  if (
    startsWithBytes(bytes, PDF_MAGIC)
    || startsWithBytes(bytes, ZIP_MAGIC)
    || startsWithBytes(bytes, ELF_MAGIC)
    || startsWithBytes(bytes, MZ_MAGIC)
    || startsWithBytes(bytes, PNG_MAGIC)
    || startsWithBytes(bytes, JPEG_MAGIC)
    || isWebpBytes(bytes)
    || startsWithBytes(bytes, GIF87A_MAGIC)
    || startsWithBytes(bytes, GIF89A_MAGIC)
  ) {
    throw magicMismatchError();
  }

  for (let i = 0; i < bytes.byteLength; i += 1) {
    const byte = bytes[i];
    if (byte === 0x00) {
      throw magicMismatchError();
    }
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0c && byte !== 0x0d) {
      throw magicMismatchError();
    }
  }

  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw magicMismatchError();
  }
}

function validateImageBytes(bytes: Uint8Array, extension: '.jpg' | '.jpeg' | '.png' | '.webp'): void {
  if (extension === '.jpg' || extension === '.jpeg') {
    if (!startsWithBytes(bytes, JPEG_MAGIC)) throw magicMismatchError();
    return;
  }
  if (extension === '.png') {
    if (!startsWithBytes(bytes, PNG_MAGIC)) throw magicMismatchError();
    return;
  }
  if (!isWebpBytes(bytes)) {
    throw magicMismatchError();
  }
}

export function validateListingFileBytes(input: {
  bytes: Uint8Array;
  fileName: string;
  mimeType?: string | null;
  maxBytes?: number;
  tooLargeMessage?: string;
}): ValidatedListingFile {
  const { bytes } = input;
  const maxBytes = input.maxBytes ?? MAX_LISTING_FILE_BYTES;
  const tooLargeMessage = input.tooLargeMessage ?? LISTING_FILE_TOO_LARGE_MESSAGE;
  if (bytes.byteLength === 0) {
    throw new AppError('FILE_REQUIRED', 'Bir dosya seç.', 400);
  }
  if (bytes.byteLength > maxBytes) {
    throw new AppError('FILE_TOO_LARGE', tooLargeMessage, 413);
  }

  const safeFileName = sanitizeFileName(input.fileName);
  const extension = extractExtension(safeFileName);

  if (MACRO_EXTENSIONS.has(extension)) {
    throw macroNotAllowedError();
  }
  if (!isAllowedExtension(extension)) {
    throw new AppError(
      'FILE_TYPE_UNSUPPORTED',
      'Desteklenen dosya türleri: PDF, DOCX, PPTX, XLSX, TXT, JPEG, PNG, WebP.',
      415,
    );
  }

  const spec = EXTENSION_SPECS[extension];
  const normalizedMime = input.mimeType ? input.mimeType.split(';', 1)[0].trim().toLowerCase() : '';
  if (normalizedMime) {
    if (normalizedMime.includes('macroenabled')) {
      throw macroNotAllowedError();
    }
    if (!spec.allowedMimes.has(normalizedMime)) {
      throw new AppError('FILE_MIME_MISMATCH', 'Dosya uzantısı ile içerik türü uyuşmuyor.', 415);
    }
  }

  switch (extension) {
    case '.pdf':
      if (!startsWithBytes(bytes, PDF_MAGIC)) {
        throw magicMismatchError();
      }
      break;
    case '.docx':
    case '.pptx':
    case '.xlsx':
      validateOoxmlBytes(bytes, extension);
      break;
    case '.txt':
      validateTxtBytes(bytes);
      break;
    case '.jpg':
    case '.jpeg':
    case '.png':
    case '.webp':
      validateImageBytes(bytes, extension);
      break;
  }

  return {
    fileKind: spec.fileKind,
    mimeType: spec.canonicalMime,
    extension,
    safeFileName,
    sizeBytes: bytes.byteLength,
  };
}
