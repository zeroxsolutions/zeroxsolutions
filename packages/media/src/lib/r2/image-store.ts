/// <reference types="@cloudflare/workers-types" />
import type { EncodedImage } from '../image-encoder/port.js';
import type { IImageStore, StoredImage } from '../image-store/port.js';

/** The most keys one R2 delete takes. */
const R2_DELETE_BATCH = 1000;

/** Backs the image store port with a worker's R2 bucket binding. */
export class R2ImageStore implements IImageStore {
  constructor(private readonly bucket: R2Bucket) {}

  async put(key: string, image: Pick<EncodedImage, 'bytes' | 'format'>): Promise<void> {
    // The type rides on the object, so whatever reads the bucket later needs no second source for it.
    await this.bucket.put(key, image.bytes, { httpMetadata: { contentType: image.format } });
  }

  async get(key: string): Promise<StoredImage | null> {
    const object = await this.bucket.get(key);
    // `httpEtag` rather than `etag`: it is already quoted, as an `ETag` header must be.
    return object && { body: object.body, etag: object.httpEtag, size: object.size };
  }

  async copy(fromKey: string, toKey: string): Promise<boolean> {
    // The binding has no server-side copy, so the body streams through this isolate once, never buffered whole.
    const source = await this.bucket.get(fromKey);
    if (source === null) return false;
    await this.bucket.put(toKey, source.body, { httpMetadata: source.httpMetadata });
    return true;
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += R2_DELETE_BATCH) {
      await this.bucket.delete(keys.slice(start, start + R2_DELETE_BATCH));
    }
  }
}
