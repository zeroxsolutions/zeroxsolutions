/** The port encoded images are kept behind. Nothing here decides whether a caller may read one. */
import type { EncodedImage } from '../image-encoder/port.js';

/** One stored image as a read streams it. */
export interface StoredImage {
  readonly body: ReadableStream<Uint8Array>;
  /** Quoted, ready for an `ETag` header. */
  readonly etag: string;
  readonly size: number;
}

/** Where encoded images are kept, by a key the caller derives. */
export interface IImageStore {
  /** Writes the bytes under `key`, with `image.format` as the object's content type. */
  put(key: string, image: Pick<EncodedImage, 'bytes' | 'format'>): Promise<void>;
  /** Null when no object carries the key. */
  get(key: string): Promise<StoredImage | null>;
  /**
   * Writes the object `fromKey` holds under `toKey` as well, its content type kept, leaving the first in place.
   *
   * @returns false, having written nothing, when no object carries `fromKey`
   */
  copy(fromKey: string, toKey: string): Promise<boolean>;
  /** Deleting a key that holds nothing succeeds, and an empty list makes no call. */
  delete(keys: readonly string[]): Promise<void>;
}
