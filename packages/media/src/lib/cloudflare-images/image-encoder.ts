/// <reference types="@cloudflare/workers-types" />
import { ImageDimensionsExceeded, ImageEncodingFailed, ImageFormatNotAccepted } from '../image-encoder/errors.js';
import type { EncodeImageOptions, EncodedImage, IImageEncoder } from '../image-encoder/port.js';

/**
 * The Images binding's codes this adapter names, each raising the port's class. 9520 is what the binding
 * answers `info` for a format it does not read. 9523 is every other internal failure of the binding, bytes
 * no decoder reads among them, so it is left with any code not here to `ImageEncodingFailed`.
 */
const REFUSALS = {
  9520: ImageFormatNotAccepted,
} as const satisfies Record<number, new (options?: ErrorOptions) => Error>;

/** `call`'s answer, or the port's class for its failure, the binding's error kept as `cause`. */
async function throughBinding<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (cause) {
    const code = (cause as { code?: unknown } | null | undefined)?.code;
    const Refusal =
      typeof code === 'number' && Object.hasOwn(REFUSALS, code)
        ? REFUSALS[code as keyof typeof REFUSALS]
        : ImageEncodingFailed;
    throw new Refusal({ cause });
  }
}

/** A one-chunk stream over `bytes`. Each binding call takes a fresh one, because a stream reads once. */
function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller): void {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/** Backs the encoder port with a worker's Cloudflare Images binding. */
export class CloudflareImageEncoder implements IImageEncoder {
  constructor(private readonly binding: ImagesBinding) {}

  async encode(bytes: Uint8Array, options: EncodeImageOptions): Promise<EncodedImage> {
    const info = await throughBinding(() => this.binding.info(streamOf(bytes)));
    // An SVG answers its format and no size: it has no pixels, and it is a document a browser runs.
    if (!('width' in info) || !(options.accept as readonly string[]).includes(info.format)) {
      throw new ImageFormatNotAccepted();
    }
    const longest = Math.max(info.width, info.height);
    if (longest > options.maxSide) throw new ImageDimensionsExceeded({ limit: options.maxSide, length: longest });

    const { fit, width, height } = options.resize;
    const encoded = await throughBinding(async () => {
      const result = await this.binding
        .input(streamOf(bytes))
        .transform({ fit, width, height })
        .output({ format: options.format });
      return new Uint8Array(await result.response().arrayBuffer());
    });

    // Measured off the output rather than computed from the input, so the size is the one the binding wrote,
    // however it rounded.
    const written = await throughBinding(() => this.binding.info(streamOf(encoded)));
    if (!('width' in written)) throw new ImageEncodingFailed({ cause: written });
    return { bytes: encoded, format: options.format, width: written.width, height: written.height };
  }
}
