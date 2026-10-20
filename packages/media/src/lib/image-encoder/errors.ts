/**
 * What the image encoder raises. An adapter translates its provider's refusals into these, so nothing above
 * the adapter reads a provider's vocabulary.
 *
 * Every message is a constant. A provider's own text can name what the upload held, so it stays in `cause`,
 * and a caller logs the class, never `cause` or `String(error)`.
 */

/** The bytes are a format the caller does not take, or one with no pixel size; the declared type is never read. */
export class ImageFormatNotAccepted extends Error {
  /** @param options - `cause` is the provider's refusal where an adapter translated one */
  constructor(options?: ErrorOptions) {
    super('Image format not accepted', options);
    this.name = 'ImageFormatNotAccepted';
  }
}

/** A side of the input is over the caller's bound. */
export class ImageDimensionsExceeded extends Error {
  /** The bound the caller set, in pixels. */
  readonly limit: number;
  /** The side that exceeded it, in pixels, as the bytes measured it. */
  readonly length: number;

  /** @param errorOptions - `cause` is the provider's refusal where an adapter translated one */
  constructor(options: { limit: number; length: number }, errorOptions?: ErrorOptions) {
    super('Image dimensions exceeded', errorOptions);
    this.name = 'ImageDimensionsExceeded';
    this.limit = options.limit;
    this.length = options.length;
  }
}

/** The encoder failed for a reason no other class here names. */
export class ImageEncodingFailed extends Error {
  /** @param options - `cause` is the provider's error, for a debugger and never for a log line or a response */
  constructor(options?: ErrorOptions) {
    super('Image encoding failed', options);
    this.name = 'ImageEncodingFailed';
  }
}
