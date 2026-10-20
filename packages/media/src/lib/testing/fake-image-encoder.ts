import { ImageEncodingFailed } from '../image-encoder/errors.js';
import type { EncodeImageOptions, EncodedImage, IImageEncoder } from '../image-encoder/port.js';
import { imageBytes, readImageBytes } from './image-bytes.js';

/**
 * Encodes every {@link imageBytes} upload, fitting the size it names to `options.resize` and answering
 * `imageBytes` of the result. It refuses nothing on its own: a format outside `accept`, a side over
 * `maxSide` and the provider's own reading are this package's to assert against the real binding, and a
 * case wanting a refusal queues it with {@link FakeImageEncoder.failNext}.
 */
export class FakeImageEncoder implements IImageEncoder {
  /** Every encode it answered, in order; a failed one is not among them. */
  readonly calls: { bytes: Uint8Array; options: EncodeImageOptions }[] = [];
  private readonly failures: Error[] = [];

  /** The next call that has no failure queued before it throws `error`. */
  failNext(error: Error = new ImageEncodingFailed()): void {
    this.failures.push(error);
  }

  async encode(bytes: Uint8Array, options: EncodeImageOptions): Promise<EncodedImage> {
    const failure = this.failures.shift();
    if (failure) throw failure;
    const image = readImageBytes(bytes);
    // Not a refusal: bytes no fixture wrote are a case holding the fixture wrong, and a refusal here would
    // let a spec of the failure path pass on that mistake.
    if (!image) throw new Error('FakeImageEncoder was handed bytes imageBytes did not write');

    const { fit, width: boxWidth, height: boxHeight } = options.resize;
    const scale = Math.min(1, boxWidth / image.width, boxHeight / image.height);
    const width = fit === 'cover' ? boxWidth : Math.round(image.width * scale);
    const height = fit === 'cover' ? boxHeight : Math.round(image.height * scale);
    this.calls.push({ bytes, options });
    return { bytes: imageBytes({ format: options.format, width, height }), format: options.format, width, height };
  }
}
