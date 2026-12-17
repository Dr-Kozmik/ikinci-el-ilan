import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import {
  MAX_LISTING_FILE_BYTES,
  contentDispositionAttachment,
  sanitizeFileName,
  validateListingFileBytes,
} from '@/features/listings/file-validation';

type ZipEntrySpec = {
  name: string;
  content: string | Uint8Array;
  compressionMethod?: 0 | 8;
};

/**
 * Constructs a real minimal ZIP archive (local headers + central directory + EOCD)
 * supporting both stored (method 0) and raw-deflated (method 8) entries.
 */
function buildMinimalZip(entries: ZipEntrySpec[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const rawData =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const method = entry.compressionMethod ?? 0;
    const compressedData = method === 8 ? new Uint8Array(deflateRawSync(rawData)) : rawData;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true); // Local file header signature
    localView.setUint16(4, 20, true); // Version needed
    localView.setUint16(6, 0, true); // General purpose flags
    localView.setUint16(8, method, true); // Compression method
    localView.setUint32(18, compressedData.byteLength, true);
    localView.setUint32(22, rawData.byteLength, true);
    localView.setUint16(26, nameBytes.byteLength, true);
    localView.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, compressedData);

    const cdHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cdView = new DataView(cdHeader.buffer);
    cdView.setUint32(0, 0x02014b50, true); // Central directory file header signature
    cdView.setUint16(4, 20, true); // Version made by
    cdView.setUint16(6, 20, true); // Version needed
    cdView.setUint16(8, 0, true); // Flags
    cdView.setUint16(10, method, true);
    cdView.setUint32(20, compressedData.byteLength, true);
    cdView.setUint32(24, rawData.byteLength, true);
    cdView.setUint16(28, nameBytes.byteLength, true);
    cdView.setUint16(30, 0, true); // Extra length
    cdView.setUint16(32, 0, true); // Comment length
    cdView.setUint16(34, 0, true); // Disk number start
    cdView.setUint32(42, offset, true); // Relative offset of local header
    cdHeader.set(nameBytes, 46);

    cdParts.push(cdHeader);
    offset += localHeader.byteLength + compressedData.byteLength;
  }

  const cdOffset = offset;
  const cdSize = cdParts.reduce((sum, part) => sum + part.byteLength, 0);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true); // EOCD signature
  eocdView.setUint16(4, 0, true); // Disk number
  eocdView.setUint16(6, 0, true); // Start disk
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdOffset, true);
  eocdView.setUint16(20, 0, true); // Comment length

  const totalLength = cdOffset + cdSize + eocd.byteLength;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    archive.set(part, cursor);
    cursor += part.byteLength;
  }
  return archive;
}

function buildContentTypesXml(mainContentType: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    `<Override PartName="/main.xml" ContentType="${mainContentType}"/>` +
    '</Types>'
  );
}

const DOCX_MAIN_CT =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const PPTX_MAIN_CT =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';
const XLSX_MAIN_CT =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';

const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

function expectAppError(fn: () => unknown, expectedCode: string, expectedStatus: number): void {
  try {
    fn();
    expect.fail(`Expected AppError(${expectedCode}, ${expectedStatus}), but no error was thrown`);
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.code).toBe(expectedCode);
    expect(appErr.status).toBe(expectedStatus);
  }
}

describe('validateListingFileBytes — valid files', () => {
  it('accepts a valid PDF file', () => {
    const result = validateListingFileBytes({
      bytes: PDF_BYTES,
      fileName: 'Termodinamik_Ders_Notu.pdf',
      mimeType: 'application/pdf',
    });
    expect(result).toEqual({
      fileKind: 'PDF',
      mimeType: 'application/pdf',
      extension: '.pdf',
      safeFileName: 'Termodinamik_Ders_Notu.pdf',
      sizeBytes: PDF_BYTES.byteLength,
    });
  });

  it('accepts valid DOCX files with both stored (method 0) and deflated (method 8) [Content_Types].xml', () => {
    for (const compressionMethod of [0, 8] as const) {
      const docxBytes = buildMinimalZip([
        {
          name: '[Content_Types].xml',
          content: buildContentTypesXml(DOCX_MAIN_CT),
          compressionMethod,
        },
        {
          name: 'word/document.xml',
          content: '<w:document/>',
          compressionMethod,
        },
      ]);

      const result = validateListingFileBytes({
        bytes: docxBytes,
        fileName: 'lab-raporu.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      expect(result).toEqual({
        fileKind: 'DOCX',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: '.docx',
        safeFileName: 'lab-raporu.docx',
        sizeBytes: docxBytes.byteLength,
      });
    }
  });

  it('accepts a valid PPTX file', () => {
    const pptxBytes = buildMinimalZip([
      {
        name: '[Content_Types].xml',
        content: buildContentTypesXml(PPTX_MAIN_CT),
        compressionMethod: 8,
      },
      {
        name: 'ppt/presentation.xml',
        content: '<p:presentation/>',
        compressionMethod: 8,
      },
    ]);

    const result = validateListingFileBytes({
      bytes: pptxBytes,
      fileName: 'hafta-03-sunum.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });

    expect(result).toEqual({
      fileKind: 'PPTX',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      extension: '.pptx',
      safeFileName: 'hafta-03-sunum.pptx',
      sizeBytes: pptxBytes.byteLength,
    });
  });

  it('accepts a valid XLSX file', () => {
    const xlsxBytes = buildMinimalZip([
      {
        name: '[Content_Types].xml',
        content: buildContentTypesXml(XLSX_MAIN_CT),
        compressionMethod: 8,
      },
      {
        name: 'xl/workbook.xml',
        content: '<workbook/>',
        compressionMethod: 0,
      },
    ]);

    const result = validateListingFileBytes({
      bytes: xlsxBytes,
      fileName: 'deney-verileri.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    expect(result).toEqual({
      fileKind: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      extension: '.xlsx',
      safeFileName: 'deney-verileri.xlsx',
      sizeBytes: xlsxBytes.byteLength,
    });
  });

  it('accepts a valid UTF-8 TXT file with Turkish characters, tabs, and newlines', () => {
    const txtBytes = new TextEncoder().encode(
      'Bölüm:\tMakine Mühendisliği\r\nTürkçe karakterler: şğüöçıİ ŞĞÜÖÇI\nÖzet tamamlandı.\n',
    );
    const result = validateListingFileBytes({
      bytes: txtBytes,
      fileName: 'ders-özeti.txt',
      mimeType: 'text/plain; charset=utf-8',
    });

    expect(result).toEqual({
      fileKind: 'TXT',
      mimeType: 'text/plain',
      extension: '.txt',
      safeFileName: 'ders-özeti.txt',
      sizeBytes: txtBytes.byteLength,
    });
  });

  it('accepts valid JPEG, PNG, and WebP files', () => {
    expect(
      validateListingFileBytes({
        bytes: JPEG_BYTES,
        fileName: 'tahta-foto.jpg',
        mimeType: 'image/jpeg',
      }),
    ).toEqual({
      fileKind: 'IMAGE',
      mimeType: 'image/jpeg',
      extension: '.jpg',
      safeFileName: 'tahta-foto.jpg',
      sizeBytes: JPEG_BYTES.byteLength,
    });

    expect(
      validateListingFileBytes({
        bytes: JPEG_BYTES,
        fileName: 'tahta-foto.jpeg',
        mimeType: 'image/jpeg',
      }),
    ).toEqual({
      fileKind: 'IMAGE',
      mimeType: 'image/jpeg',
      extension: '.jpeg',
      safeFileName: 'tahta-foto.jpeg',
      sizeBytes: JPEG_BYTES.byteLength,
    });

    expect(
      validateListingFileBytes({
        bytes: PNG_BYTES,
        fileName: 'diyagram.png',
        mimeType: 'image/png',
      }),
    ).toEqual({
      fileKind: 'IMAGE',
      mimeType: 'image/png',
      extension: '.png',
      safeFileName: 'diyagram.png',
      sizeBytes: PNG_BYTES.byteLength,
    });

    expect(
      validateListingFileBytes({
        bytes: WEBP_BYTES,
        fileName: 'sematik.webp',
        mimeType: 'image/webp',
      }),
    ).toEqual({
      fileKind: 'IMAGE',
      mimeType: 'image/webp',
      extension: '.webp',
      safeFileName: 'sematik.webp',
      sizeBytes: WEBP_BYTES.byteLength,
    });
  });
});

describe('validateListingFileBytes — rejections', () => {
  it('rejects empty files with 400 FILE_REQUIRED', () => {
    expectAppError(
      () => validateListingFileBytes({ bytes: new Uint8Array(0), fileName: 'empty.pdf' }),
      'FILE_REQUIRED',
      400,
    );
  });

  it('rejects files over 20 MB with 413 FILE_TOO_LARGE', () => {
    const oversized = new Uint8Array(MAX_LISTING_FILE_BYTES + 1);
    oversized.set(PDF_BYTES, 0);
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: oversized,
          fileName: 'huge.pdf',
          mimeType: 'application/pdf',
        }),
      'FILE_TOO_LARGE',
      413,
    );
  });

  it('rejects unsupported extensions with 415 FILE_TYPE_UNSUPPORTED', () => {
    const sample = new TextEncoder().encode('hello');
    for (const fileName of ['malware.exe', 'archive.zip', 'vector.svg', 'page.html', 'README']) {
      expectAppError(
        () => validateListingFileBytes({ bytes: sample, fileName }),
        'FILE_TYPE_UNSUPPORTED',
        415,
      );
    }
  });

  it('rejects macro-enabled Office extensions with 415 FILE_MACRO_NOT_ALLOWED', () => {
    const sample = buildMinimalZip([
      { name: '[Content_Types].xml', content: buildContentTypesXml(DOCX_MAIN_CT) },
      { name: 'word/document.xml', content: '<w:document/>' },
    ]);
    for (const ext of ['.docm', '.pptm', '.xlsm', '.dotm', '.potm', '.xltm']) {
      expectAppError(
        () => validateListingFileBytes({ bytes: sample, fileName: `dosya${ext}` }),
        'FILE_MACRO_NOT_ALLOWED',
        415,
      );
    }
  });

  it('rejects OOXML .docx containing word/vbaProject.bin with 415 FILE_MACRO_NOT_ALLOWED', () => {
    const macroDocx = buildMinimalZip([
      { name: '[Content_Types].xml', content: buildContentTypesXml(DOCX_MAIN_CT) },
      { name: 'word/document.xml', content: '<w:document/>' },
      { name: 'word/vbaProject.bin', content: new Uint8Array([0x01, 0x02, 0x03]) },
    ]);

    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: macroDocx,
          fileName: 'gizli-makro.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      'FILE_MACRO_NOT_ALLOWED',
      415,
    );
  });

  it('rejects OOXML .docx whose [Content_Types].xml mentions macroEnabled with 415 FILE_MACRO_NOT_ALLOWED', () => {
    const macroCtDocx = buildMinimalZip([
      {
        name: '[Content_Types].xml',
        content: buildContentTypesXml(
          'application/vnd.ms-word.document.macroEnabled.main+xml',
        ),
        compressionMethod: 8,
      },
      { name: 'word/document.xml', content: '<w:document/>' },
    ]);

    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: macroCtDocx,
          fileName: 'makro-ct.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      'FILE_MACRO_NOT_ALLOWED',
      415,
    );
  });

  it('rejects MIME / extension mismatches with 415', () => {
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: PDF_BYTES,
          fileName: 'notlar.pdf',
          mimeType: 'image/png',
        }),
      'FILE_MIME_MISMATCH',
      415,
    );

    const validDocx = buildMinimalZip([
      { name: '[Content_Types].xml', content: buildContentTypesXml(DOCX_MAIN_CT) },
      { name: 'word/document.xml', content: '<w:document/>' },
    ]);
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: validDocx,
          fileName: 'belge.docx',
          mimeType: 'application/vnd.ms-word.document.macroEnabled.12',
        }),
      'FILE_MACRO_NOT_ALLOWED',
      415,
    );
  });

  it('rejects magic-byte mismatches for PDF, OOXML, TXT, and images with 415 FILE_MAGIC_MISMATCH', () => {
    // PDF with PNG or plain text bytes
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: PNG_BYTES,
          fileName: 'fake.pdf',
          mimeType: 'application/pdf',
        }),
      'FILE_MAGIC_MISMATCH',
      415,
    );
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: new TextEncoder().encode('just plain text'),
          fileName: 'fake.pdf',
          mimeType: 'application/pdf',
        }),
      'FILE_MAGIC_MISMATCH',
      415,
    );

    // DOCX with plain ZIP missing [Content_Types].xml
    const zipNoContentTypes = buildMinimalZip([
      { name: 'word/document.xml', content: '<w:document/>' },
    ]);
    expectAppError(
      () => validateListingFileBytes({ bytes: zipNoContentTypes, fileName: 'no-ct.docx' }),
      'FILE_MAGIC_MISMATCH',
      415,
    );

    // DOCX with ZIP missing word/ directory
    const zipNoWordDir = buildMinimalZip([
      { name: '[Content_Types].xml', content: buildContentTypesXml(DOCX_MAIN_CT) },
      { name: 'other/file.xml', content: '<x/>' },
    ]);
    expectAppError(
      () => validateListingFileBytes({ bytes: zipNoWordDir, fileName: 'no-word.docx' }),
      'FILE_MAGIC_MISMATCH',
      415,
    );

    // DOCX containing PPTX structure & presentation content type
    const pptxDisguisedAsDocx = buildMinimalZip([
      { name: '[Content_Types].xml', content: buildContentTypesXml(PPTX_MAIN_CT) },
      { name: 'ppt/presentation.xml', content: '<p:presentation/>' },
    ]);
    expectAppError(
      () => validateListingFileBytes({ bytes: pptxDisguisedAsDocx, fileName: 'wrong-kind.docx' }),
      'FILE_MAGIC_MISMATCH',
      415,
    );

    // TXT with ELF, MZ, PDF, PNG headers, NUL byte, or invalid UTF-8
    const invalidTxtPayloads: Uint8Array[] = [
      new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]), // ELF
      new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), // MZ
      PDF_BYTES,
      PNG_BYTES,
      new Uint8Array([0x41, 0x42, 0x00, 0x43]), // NUL byte
      new Uint8Array([0xff, 0xfe, 0x41]), // Invalid UTF-8
    ];
    for (const payload of invalidTxtPayloads) {
      expectAppError(
        () =>
          validateListingFileBytes({
            bytes: payload,
            fileName: 'notes.txt',
            mimeType: 'text/plain',
          }),
        'FILE_MAGIC_MISMATCH',
        415,
      );
    }

    // PNG with JPEG bytes
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: JPEG_BYTES,
          fileName: 'fake.png',
          mimeType: 'image/png',
        }),
      'FILE_MAGIC_MISMATCH',
      415,
    );

    // WebP with RIFF non-WEBP header (e.g. RIFF....WAVE)
    const riffWaveBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
    ]);
    expectAppError(
      () =>
        validateListingFileBytes({
          bytes: riffWaveBytes,
          fileName: 'fake.webp',
          mimeType: 'image/webp',
        }),
      'FILE_MAGIC_MISMATCH',
      415,
    );
  });
});

describe('sanitizeFileName & contentDispositionAttachment', () => {
  it('strips path traversal, control chars, illegal chars, and leading dots', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\evil\\not.pdf')).toBe('not.pdf');
    expect(sanitizeFileName('a\x00b\x1fc\x7f.pdf')).toBe('abc.pdf');
    expect(sanitizeFileName('not<1>:2"3|4?5*6.pdf')).toBe('not-1--2-3-4-5-6.pdf');
    expect(sanitizeFileName('.hidden.pdf')).toBe('hidden.pdf');
    expect(sanitizeFileName('...secret.txt')).toBe('secret.txt');
  });

  it('truncates long names (>120 chars) while preserving the extension', () => {
    const longStem = 'a'.repeat(150);
    const result = sanitizeFileName(`${longStem}.docx`);
    expect(result.length).toBeLessThanOrEqual(120);
    expect(result.endsWith('.docx')).toBe(true);
    expect(result).toBe(`${'a'.repeat(115)}.docx`);
  });

  it('falls back to "dosya" for empty or dot/whitespace/control-only names', () => {
    expect(sanitizeFileName('')).toBe('dosya');
    expect(sanitizeFileName('   ')).toBe('dosya');
    expect(sanitizeFileName('...')).toBe('dosya');
    expect(sanitizeFileName('\x00\x01\x1f')).toBe('dosya');
    expect(sanitizeFileName('path/to/...')).toBe('dosya');
  });

  it('produces an attachment header with ASCII fallback and RFC 5987 UTF-8 encoding for Turkish characters', () => {
    const header = contentDispositionAttachment("Mühendislik_Çözüm_İleri'26.pdf");
    expect(header.startsWith('attachment; filename="')).toBe(true);
    expect(header).toContain('filename="Muhendislik_Cozum_Ileri\'26.pdf"');
    expect(header).toContain("filename*=UTF-8''");
    expect(header).toContain(
      "filename*=UTF-8''M%C3%BChendislik_%C3%87%C3%B6z%C3%BCm_%C4%B0leri%2726.pdf",
    );
  });
});
