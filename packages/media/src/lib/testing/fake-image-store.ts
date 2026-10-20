import type { EncodedImageFormat } from '../image-encoder/port.js';
import type { IImageStore, StoredImage } from '../image-store/port.js';

/** A content hash in R2's quoted `httpEtag` form: equal bytes tag alike, changed bytes differently. FNV-1a, 32 bits. */
function etagOf(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return `"${hash.toString(16).padStart(8, '0')}"`;
}

/** An in-memory store that records what it deleted, and fails one put or one delete when a case asks. */
export class FakeImageStore implements IImageStore {
  readonly objects = new Map<string, { bytes: Uint8Array; format: EncodedImageFormat }>();
  /** Every key a delete was asked for, in order, a failed delete's among them. */
  readonly deleted: string[] = [];
  private failPut = false;
  private failDelete = false;

  /** The next `put` rejects and stores nothing. */
  failNextPut(): void {
    this.failPut = true;
  }

  /** The next `delete` rejects and deletes nothing. */
  failNextDelete(): void {
    this.failDelete = true;
  }

  async put(key: string, image: { bytes: Uint8Array; format: EncodedImageFormat }): Promise<void> {
    if (this.failPut) {
      this.failPut = false;
      throw new Error('FakeImageStore refused the put');
    }
    // A copy: the caller's buffer stays theirs to reuse, and a stored object never changes under a read.
    this.objects.set(key, { bytes: new Uint8Array(image.bytes), format: image.format });
  }

  async get(key: string): Promise<StoredImage | null> {
    const object = this.objects.get(key);
    if (!object) return null;
    const { bytes } = object;
    const body = new ReadableStream<Uint8Array>({
      start(controller): void {
        controller.enqueue(new Uint8Array(bytes));
        controller.close();
      },
    });
    return { body, etag: etagOf(bytes), size: bytes.byteLength };
  }

  async copy(fromKey: string, toKey: string): Promise<boolean> {
    const object = this.objects.get(fromKey);
    if (!object) return false;
    this.objects.set(toKey, { bytes: new Uint8Array(object.bytes), format: object.format });
    return true;
  }

  async delete(keys: readonly string[]): Promise<void> {
    this.deleted.push(...keys);
    if (this.failDelete) {
      this.failDelete = false;
      throw new Error('FakeImageStore refused the delete');
    }
    for (const key of keys) this.objects.delete(key);
  }
}
