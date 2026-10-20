/** The port an upload is re-encoded through, and the shapes it takes and answers. */

/** The formats an upload may be, as its bytes show them: the ones the Images binding reads, less SVG. */
export type ImageFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif';

/** The formats an encode may write. */
export type EncodedImageFormat = 'image/webp' | 'image/jpeg' | 'image/png';

/**
 * The box an image is fitted to. `cover` fills it exactly and crops what falls outside; `scale-down` fits
 * the image inside it, keeping the ratio, and never enlarges one already smaller.
 */
export interface ImageResize {
  readonly fit: 'cover' | 'scale-down';
  readonly width: number;
  readonly height: number;
}

/** The caller's policy for one encode. Every field is the caller's to state; none has a default. */
export interface EncodeImageOptions {
  /** The formats the caller takes, judged from the bytes and never from a declared type. */
  readonly accept: readonly ImageFormat[];
  /** The longest side, in pixels, the input may have; a side equal to it is taken. */
  readonly maxSide: number;
  readonly resize: ImageResize;
  readonly format: EncodedImageFormat;
}

/** An image as written: re-encoded, fitted, and carrying none of the input's metadata. */
export interface EncodedImage {
  readonly bytes: Uint8Array;
  readonly format: EncodedImageFormat;
  /** Measured off the written bytes, so it is what a reader lays the image out at. */
  readonly width: number;
  readonly height: number;
}

/** Re-encodes an upload under the caller's policy. */
export interface IImageEncoder {
  /**
   * Reads the format and size from the bytes, fits the image to `options.resize` and writes it as
   * `options.format`. Re-encoding drops the metadata a camera wrote, a GPS position among it.
   *
   * @throws ImageFormatNotAccepted - the bytes are a format outside `options.accept`, or have no pixel size (SVG)
   * @throws ImageDimensionsExceeded - a side of the input is over `options.maxSide`
   * @throws ImageEncodingFailed - any other failure, the provider's error as `cause`
   */
  encode(bytes: Uint8Array, options: EncodeImageOptions): Promise<EncodedImage>;
}
