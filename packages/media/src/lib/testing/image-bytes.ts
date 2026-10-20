import type { ImageFormat } from '../image-encoder/port.js';

/** The opening bytes of each format, as a magic-byte check reads them. */
const SIGNATURES = {
  'image/jpeg': [0xff, 0xd8, 0xff, 0xe0],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  // RIFF, a length the fixture leaves at zero, then the form type.
  'image/webp': [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
  'image/gif': [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  // An ISO box: a size the fixture leaves at zero, `ftyp`, then the `avif` brand.
  'image/avif': [0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66],
} as const satisfies Record<ImageFormat, readonly number[]>;

/** What an image fake reads off {@link imageBytes} in place of the header a decoder reads. */
export interface FakeImage {
  readonly format: ImageFormat;
  readonly width: number;
  readonly height: number;
}

/**
 * An upload the fakes read: the format's real signature, then its size as JSON. No decoder reads it, so it
 * belongs only in a spec that runs fakes. Defaults to what a phone takes, a 4032 x 3024 JPEG, so a case names
 * only what it is about.
 */
export function imageBytes(options: Partial<FakeImage> = {}): Uint8Array<ArrayBuffer> {
  const image: FakeImage = {
    format: options.format ?? 'image/jpeg',
    width: options.width ?? 4032,
    height: options.height ?? 3024,
  };
  const body = new TextEncoder().encode(JSON.stringify(image));
  const signature = SIGNATURES[image.format];
  const bytes = new Uint8Array(signature.length + body.length);
  bytes.set(signature);
  bytes.set(body, signature.length);
  return bytes;
}

/** What {@link imageBytes} wrote into `bytes`, or null for bytes it did not write. */
export function readImageBytes(bytes: Uint8Array): FakeImage | null {
  const start = bytes.indexOf(0x7b); // `{`
  if (start < 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes.subarray(start)));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { format, width, height } = parsed as Record<string, unknown>;
  if (typeof format !== 'string' || !Object.hasOwn(SIGNATURES, format)) return null;
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  return { format: format as ImageFormat, width: width as number, height: height as number };
}
