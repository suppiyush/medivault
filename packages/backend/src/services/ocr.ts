import Tesseract from 'tesseract.js';
import pdfParse from 'pdf-parse';

export type FileKind = 'pdf' | 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'tiff' | 'text';

/**
 * Detect the real format from the buffer's magic bytes. The caller's mimeType
 * (often guessed from a filename) is unreliable — e.g. a ".txt" report must not
 * be sent to the OCR engine, which crashes the process on non-image input.
 */
function sniff(buffer: Buffer): FileKind {
  if (buffer.length >= 5 && buffer.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.length >= 6 && buffer.toString('latin1', 0, 3) === 'GIF') return 'gif';
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) return 'bmp';
  if (buffer.length >= 4 && ((buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a) || (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00))) return 'tiff';
  return 'text';
}

const IMAGE_KINDS: ReadonlySet<FileKind> = new Set(['png', 'jpeg', 'gif', 'webp', 'bmp', 'tiff']);

/** Detect a file's real format from its magic bytes. */
export function detectFileKind(buffer: Buffer): FileKind {
  return sniff(buffer);
}

/** Whether a detected kind is a raster image (vs PDF/text). */
export function isImageKind(kind: FileKind): boolean {
  return IMAGE_KINDS.has(kind);
}

/** Count of non-whitespace characters — used to tell a real document from a
 *  picture that OCR couldn't read. */
export function meaningfulTextLength(text: string): number {
  return text.replace(/\s+/g, '').length;
}

/**
 * Extract plain text from a decrypted document buffer.
 * - PDFs are parsed for embedded text.
 * - Real images are OCR'd (failures are swallowed, never thrown).
 * - Everything else is decoded as UTF-8 text.
 *
 * `mimeType` is accepted for backwards compatibility but the actual format is
 * always determined by sniffing, so a wrong/guessed MIME can't break anything.
 */
export async function extractText(buffer: Buffer, _mimeType?: string): Promise<string> {
  const kind = sniff(buffer);

  if (kind === 'pdf') {
    try {
      const data = await pdfParse(buffer);
      return data.text;
    } catch {
      return '';
    }
  }

  if (IMAGE_KINDS.has(kind)) {
    try {
      const result = await Tesseract.recognize(buffer, 'eng', { logger: () => {} });
      return result.data.text;
    } catch {
      // OCR couldn't read this image — return empty rather than crash.
      return '';
    }
  }

  // Plain text (or unknown) — decode as UTF-8.
  return buffer.toString('utf-8');
}
